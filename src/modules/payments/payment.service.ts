import { MongoServerError, type ObjectId, type Filter, type WithId } from "mongodb";
import type Stripe from "stripe";
import { collections } from "../../config/db.js";
import { clientOrigin, env } from "../../config/env.js";
import { GATEWAY_CURRENCY, MAX_PAYABLE_BDT, toGatewayMinor } from "../../config/payment.js";
import { getStripe } from "../../config/stripe.js";
import type { AuthUser } from "../../types/auth.js";
import type { Booking, Transaction } from "../../types/models.js";
import { ApiError } from "../../utils/apiError.js";
import { formatDateLabel } from "../../utils/dates.js";
import { buildMeta, getSkip } from "../../utils/pagination.js";
import { generateTransactionId } from "../../utils/transactionId.js";
import { notify } from "../notifications/notification.service.js";
import type { PaymentsQuery } from "./payment.schema.js";

const SESSION_MINUTES = 31; // Stripe requires a checkout session to live at least 30 minutes
const SETUP_GRACE_MS = 2 * 60_000;
const OPEN_PAYMENT_STATUSES = ["unpaid", "pending", "failed"] as const;

const money = (n: number) => `${n.toLocaleString("en-US")} BDT`;
const ref = (id: ObjectId) => id.toHexString().slice(-6).toUpperCase();
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const isDuplicateKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

function mapStripeError(error: unknown): ApiError {
  const e = error as { type?: string; code?: string; message?: string };
  console.error("Stripe error:", e?.type, e?.code, e?.message);

  if (e?.code === "amount_too_small") {
    return ApiError.badRequest(
      "This booking amount is below the minimum online payment amount. Please contact support."
    );
  }
  if (e?.code === "amount_too_large") {
    return ApiError.badRequest("This booking amount is above the online payment limit. Please contact support.");
  }
  if (/currency/i.test(e?.message ?? "")) {
    return new ApiError(503, "Online payments are not available in this currency right now. Please contact support.");
  }
  return new ApiError(502, "Our payment provider is unavailable right now. Please try again in a few minutes.");
}

// Always expands the charge so we can record the card brand, last 4 digits and receipt link
const retrieveSession = (id: string) =>
  getStripe().checkout.sessions.retrieve(id, { expand: ["payment_intent.latest_charge"] });

/* --------------------------- state changes --------------------------- */

async function markFailed(txn: WithId<Transaction>, reason: string) {
  const now = new Date();
  const result = await collections
    .transactions()
    .updateOne({ _id: txn._id, status: "pending" }, { $set: { status: "failed", failureReason: reason, updatedAt: now } });

  // Release the booking so the customer can pay again
  if (result.modifiedCount) {
    await collections
      .bookings()
      .updateOne({ _id: txn.bookingId, paymentStatus: "pending" }, { $set: { paymentStatus: "unpaid", updatedAt: now } });
  }
}

async function refundDuplicate(txn: WithId<Transaction>, intentId?: string) {
  console.error("DUPLICATE PAYMENT for booking", String(txn.bookingId), "transaction", txn.transactionId);
  if (intentId) {
    try {
      await getStripe().refunds.create({ payment_intent: intentId }, { idempotencyKey: `dup-${txn.transactionId}` });
    } catch (error) {
      console.error("Automatic refund failed. Refund this payment manually in Stripe:", intentId, error);
    }
  }
  const now = new Date();
  await collections.transactions().updateOne(
    { _id: txn._id },
    {
      $set: {
        status: "refunded",
        failureReason: "duplicate_payment",
        refundedAt: now,
        ...(intentId ? { gatewayPaymentIntentId: intentId } : {}),
        updatedAt: now,
      },
    }
  );
}

/**
 * Verifies a Checkout Session against what WE created, then marks the payment as paid.
 * Safe to call any number of times, from the webhook, the success page or a page load.
 * Returns false if the payment turned out to be a duplicate (it is refunded automatically).
 */
async function finalizePaid(txn: WithId<Transaction>, session: Stripe.Checkout.Session): Promise<boolean> {
  const valid =
    session.payment_status === "paid" &&
    session.amount_total === txn.gatewayAmount &&
    session.currency === txn.gatewayCurrency &&
    session.metadata?.transactionId === txn.transactionId &&
    session.client_reference_id === txn.transactionId;

  if (!valid) {
    console.error("Payment verification mismatch", {
      transactionId: txn.transactionId,
      expected: { amount: txn.gatewayAmount, currency: txn.gatewayCurrency },
      got: { amount: session.amount_total, currency: session.currency, status: session.payment_status },
    });
    throw ApiError.conflict(
      `We couldn't verify this payment automatically. Please contact support and quote transaction ${txn.transactionId}.`
    );
  }

  const intent =
    session.payment_intent && typeof session.payment_intent === "object" ? session.payment_intent : null;
  const charge = intent?.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const details = charge?.payment_method_details;
  const card = details?.card;
  const now = new Date();

  let firstTime = false;
  try {
    const updated = await collections.transactions().findOneAndUpdate(
      { _id: txn._id, status: { $in: ["pending", "failed"] } },
      {
        $set: {
          status: "paid",
          paidAt: now,
          method: details?.type ?? "card",
          ...(card ? { methodDetail: `${titleCase(card.brand ?? "card")} •••• ${card.last4 ?? "----"}` } : {}),
          ...(intent ? { gatewayPaymentIntentId: intent.id } : {}),
          ...(charge?.receipt_url ? { receiptUrl: charge.receipt_url } : {}),
          updatedAt: now,
        },
        $unset: { failureReason: "" },
      },
      { returnDocument: "after" }
    );
    firstTime = Boolean(updated);
  } catch (error) {
    // The unique "one paid transaction per booking" index fired: this is a second payment
    if (isDuplicateKey(error)) {
      await refundDuplicate(txn, intent?.id);
      return false;
    }
    throw error;
  }

  const paid = await collections.transactions().findOne({ _id: txn._id, status: "paid" });
  if (!paid) return false; // refunded in the meantime

  await collections.bookings().updateOne(
    { _id: txn.bookingId, paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] } },
    { $set: { paymentStatus: "paid", paidAt: paid.paidAt ?? now, updatedAt: now } }
  );

  if (firstTime) {
    await Promise.all([
      notify(txn.customerId, {
        title: "Payment successful",
        message: `Your payment of ${money(txn.amount)} for "${txn.packageName}" was received. Transaction ${txn.transactionId}.`,
        link: `/dashboard/customer/bookings/${txn.bookingId}`,
      }),
      notify(txn.managerId, {
        title: "Payment received",
        message: `${txn.customerName} paid ${money(txn.amount)} for "${txn.packageName}" (booking #${ref(txn.bookingId)}).`,
        link: "/dashboard/manager/payments",
      }),
    ]);
  }
  return true;
}

async function markRefunded(paymentIntentId: string) {
  const now = new Date();
  const txn = await collections.transactions().findOneAndUpdate(
    { gatewayPaymentIntentId: paymentIntentId, status: "paid" },
    { $set: { status: "refunded", refundedAt: now, updatedAt: now } },
    { returnDocument: "after" }
  );
  if (!txn) return;

  await collections
    .bookings()
    .updateOne({ _id: txn.bookingId }, { $set: { paymentStatus: "refunded", updatedAt: now } });

  const message = `The payment of ${money(txn.amount)} for "${txn.packageName}" was refunded.`;
  await Promise.all([
    notify(txn.customerId, {
      title: "Payment refunded",
      message,
      link: `/dashboard/customer/bookings/${txn.bookingId}`,
    }),
    notify(txn.managerId, { title: "Payment refunded", message, link: "/dashboard/manager/payments" }),
  ]);
}

/* --------------------------- reconcile --------------------------- */

export type Reconciled =
  | { kind: "paid" }
  | { kind: "open"; url: string }
  | { kind: "processing" }
  | { kind: "creating" }
  | { kind: "expired" };

/** Asks Stripe what really happened to this transaction and syncs our records */
export async function reconcileTransaction(txn: WithId<Transaction>): Promise<Reconciled> {
  if (!txn.gatewaySessionId) {
    if (txn.status === "pending" && Date.now() - txn.createdAt.getTime() < SETUP_GRACE_MS) {
      return { kind: "creating" };
    }
    if (txn.status === "pending") await markFailed(txn, "setup_failed");
    return { kind: "expired" };
  }

  const session = await retrieveSession(txn.gatewaySessionId);

  if (session.payment_status === "paid") {
    return (await finalizePaid(txn, session)) ? { kind: "paid" } : { kind: "expired" };
  }
  if (session.status === "expired") {
    if (txn.status === "pending") await markFailed(txn, "expired");
    return { kind: "expired" };
  }
  if (txn.status === "failed") return { kind: "expired" };
  if (session.status === "open" && session.url) return { kind: "open", url: session.url };
  return { kind: "processing" };
}

/** Called when a booking is opened: fixes bookings whose payment finished while nobody was watching */
export async function reconcileBookingPayment(bookingId: ObjectId) {
  const txn = await collections.transactions().findOne({ bookingId, status: "pending" });
  if (txn) {
    await reconcileTransaction(txn);
    return;
  }
  await collections
    .bookings()
    .updateOne({ _id: bookingId, paymentStatus: "pending" }, { $set: { paymentStatus: "unpaid", updatedAt: new Date() } });
}

/* --------------------------- checkout --------------------------- */

export async function createCheckout(user: AuthUser, bookingId: ObjectId) {
  const booking = await collections.bookings().findOne({ _id: bookingId, customerId: user.id });
  if (!booking) throw ApiError.notFound("Booking not found");

  if (booking.status !== "completed") {
    throw ApiError.conflict("Payment opens after the caterer marks your event as completed.");
  }
  if (booking.paymentStatus === "paid") throw ApiError.conflict("This booking has already been paid.");
  if (booking.paymentStatus === "refunded") throw ApiError.conflict("The payment for this booking was refunded.");

  // The amount comes from the price saved with the booking, never from the request
  const amount = booking.packageSnapshot.pricePerPerson * booking.guestCount;
  if (amount !== booking.totalAmount) {
    console.error("Booking total mismatch", String(bookingId), amount, booking.totalAmount);
    throw new ApiError(500, "We couldn't prepare this payment. Please contact support.");
  }
  if (amount > MAX_PAYABLE_BDT) {
    throw ApiError.badRequest(
      `This amount is above the online payment limit of ${money(MAX_PAYABLE_BDT)}. Please contact support to arrange payment.`
    );
  }

  // A payment may already be in progress: reuse that checkout page instead of making a second one
  const pending = await collections.transactions().findOne({ bookingId, status: "pending" });
  if (pending) {
    const state = await reconcileTransaction(pending);
    switch (state.kind) {
      case "open":
        return { url: state.url, transactionId: pending.transactionId };
      case "paid":
        throw ApiError.conflict("This booking has already been paid.");
      case "processing":
        throw ApiError.conflict("Your payment is still being processed. Please check again in a moment.");
      case "creating":
        throw ApiError.conflict("Your payment is being set up. Please try again in a few seconds.");
      case "expired":
        break; // the old session is gone: continue with a fresh one
    }
  }

  return startNewCheckout(booking);
}

async function startNewCheckout(booking: WithId<Booking>) {
  const stripe = getStripe();
  const bookingId = booking._id;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MINUTES * 60_000);
  const gatewayAmount = toGatewayMinor(booking.totalAmount);

  // 1) Reserve the payment slot. The database allows only ONE pending transaction per booking.
  let txn: WithId<Transaction> | null = null;
  for (let attempt = 0; attempt < 3 && !txn; attempt++) {
    const doc: Transaction = {
      transactionId: generateTransactionId(),
      bookingId,
      customerId: booking.customerId,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      managerId: booking.managerId,
      packageName: booking.packageSnapshot.name,
      amount: booking.totalAmount,
      currency: "BDT",
      gatewayName: "stripe",
      gatewayAmount,
      gatewayCurrency: GATEWAY_CURRENCY,
      method: "card",
      status: "pending",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    try {
      const { insertedId } = await collections.transactions().insertOne(doc);
      txn = { ...doc, _id: insertedId };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const clash = await collections.transactions().countDocuments({ bookingId, status: "pending" }, { limit: 1 });
      if (clash) {
        throw ApiError.conflict("A payment for this booking is already being set up. Please try again in a few seconds.");
      }
      // otherwise the generated transaction id collided: loop and try a new one
    }
  }
  if (!txn) throw new ApiError(500, "We couldn't prepare this payment. Please try again.");
  const reserved = txn;

  // 2) Show the booking as "payment pending"
  await collections
    .bookings()
    .updateOne(
      { _id: bookingId, paymentStatus: { $in: ["unpaid", "failed"] } },
      { $set: { paymentStatus: "pending", updatedAt: now } }
    );

  // 3) Create Stripe's hosted checkout page
  try {
    const { pricePerPerson, image, name } = booking.packageSnapshot;
    const note = GATEWAY_CURRENCY === "usd" ? ` (charged in USD at ${env.BDT_PER_USD} BDT = 1 USD)` : "";

    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: reserved.transactionId,
        customer_email: booking.customerEmail,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: GATEWAY_CURRENCY,
              unit_amount: gatewayAmount,
              product_data: {
                name: `${name} (${booking.guestCount.toLocaleString("en-US")} guests)`,
                description: `Catering on ${formatDateLabel(booking.eventDate)}: ${booking.guestCount.toLocaleString("en-US")} guests × ${money(pricePerPerson)}${note}`,
                ...(image.startsWith("https://") ? { images: [image] } : {}),
              },
            },
          },
        ],
        metadata: {
          transactionId: reserved.transactionId,
          bookingId: String(bookingId),
          customerId: booking.customerId,
        },
        payment_intent_data: {
          description: `Mealio booking #${ref(bookingId)}`,
          metadata: { transactionId: reserved.transactionId, bookingId: String(bookingId) },
        },
        success_url: `${clientOrigin}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientOrigin}/payment/cancel?booking=${bookingId}`,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
      },
      { idempotencyKey: reserved.transactionId }
    );

    if (!session.url) throw new Error("Stripe returned a session without a URL");

    await collections
      .transactions()
      .updateOne({ _id: reserved._id }, { $set: { gatewaySessionId: session.id, updatedAt: new Date() } });

    return { url: session.url, transactionId: reserved.transactionId };
  } catch (error) {
    await markFailed(reserved, "setup_failed"); // frees the slot so the customer can retry
    throw error instanceof ApiError ? error : mapStripeError(error);
  }
}

/* --------------------------- verify (success page) --------------------------- */

export async function verifyPayment(user: AuthUser, sessionId: string) {
  const txn = await collections.transactions().findOne({ gatewaySessionId: sessionId, customerId: user.id });
  if (!txn) throw ApiError.notFound("Payment not found");

  let status: "paid" | "processing" | "incomplete" | "failed" | "refunded";

  if (txn.status === "refunded") {
    status = "refunded";
  } else if (txn.status === "paid") {
    status = "paid";
    // Repairs the rare case where the booking was not updated after the transaction was
    await collections.bookings().updateOne(
      { _id: txn.bookingId, paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] } },
      { $set: { paymentStatus: "paid", paidAt: txn.paidAt ?? new Date(), updatedAt: new Date() } }
    );
  } else {
    const result = await reconcileTransaction(txn);
    status =
      result.kind === "paid"
        ? "paid"
        : result.kind === "open"
          ? "incomplete"
          : result.kind === "processing" || result.kind === "creating"
            ? "processing"
            : "failed";
  }

  const current = (await collections.transactions().findOne({ _id: txn._id })) ?? txn;
  return {
    status,
    transactionId: current.transactionId,
    bookingId: current.bookingId,
    amount: current.amount,
    method: current.method,
    methodDetail: current.methodDetail,
    receiptUrl: current.receiptUrl,
    paidAt: current.paidAt,
  };
}

/* --------------------------- webhook --------------------------- */

async function findTransactionForSession(session: Stripe.Checkout.Session) {
  const byTransactionId = session.metadata?.transactionId
    ? [{ transactionId: session.metadata.transactionId }]
    : [];
  const txn = await collections
    .transactions()
    .findOne({ $or: [{ gatewaySessionId: session.id }, ...byTransactionId] });

  // Rare: we crashed after Stripe created the session but before we saved its id
  if (txn && !txn.gatewaySessionId) {
    await collections
      .transactions()
      .updateOne({ _id: txn._id, gatewaySessionId: { $exists: false } }, { $set: { gatewaySessionId: session.id } });
    txn.gatewaySessionId = session.id;
  }
  return txn;
}

export async function handleStripeEvent(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      const txn = await findTransactionForSession(session);
      if (!txn || txn.status === "paid" || txn.status === "refunded") return;
      try {
        // The event only tells us WHICH session to look at: reconcile re-reads it from Stripe
        await reconcileTransaction(txn);
      } catch (error) {
        if (error instanceof ApiError) {
          console.error("Webhook could not verify payment:", error.message); // retrying won't help
          return;
        }
        throw error;
      }
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const intentId =
        typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (charge.refunded && intentId) await markRefunded(intentId);
      return;
    }
    default:
      return;
  }
}

/* --------------------------- history and summaries --------------------------- */

const TXN_PROJECTION = {
  transactionId: 1,
  bookingId: 1,
  packageName: 1,
  customerName: 1,
  amount: 1,
  currency: 1,
  method: 1,
  methodDetail: 1,
  status: 1,
  failureReason: 1,
  paidAt: 1,
  createdAt: 1,
};

async function listBy(match: Filter<Transaction>, query: PaymentsQuery) {
  if (query.status !== "all") match.status = query.status;

  const [items, total] = await Promise.all([
    collections
      .transactions()
      .find(match, { projection: TXN_PROJECTION })
      .sort({ createdAt: -1, _id: -1 })
      .skip(getSkip(query.page, query.limit))
      .limit(query.limit)
      .toArray(),
    collections.transactions().countDocuments(match),
  ]);
  return { items, meta: buildMeta(total, query.page, query.limit) };
}

export const listCustomerPayments = (user: AuthUser, query: PaymentsQuery) =>
  listBy({ customerId: user.id }, query);

export const listManagerPayments = (user: AuthUser, query: PaymentsQuery) =>
  listBy({ managerId: user.id }, query);

export async function managerSummary(user: AuthUser) {
  const [received, awaiting] = await Promise.all([
    collections
      .transactions()
      .aggregate<{ total: number; count: number }>([
        { $match: { managerId: user.id, status: "paid" } },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ])
      .toArray(),
    collections
      .bookings()
      .aggregate<{ total: number; count: number }>([
        {
          $match: {
            managerId: user.id,
            status: "completed",
            paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] },
          },
        },
        { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  return {
    totalReceived: received[0]?.total ?? 0,
    successfulTransactions: received[0]?.count ?? 0,
    pendingAmount: awaiting[0]?.total ?? 0,
    awaitingCount: awaiting[0]?.count ?? 0,
  };
}

// Completed events the customer has not paid for yet
export async function listAwaiting(user: AuthUser, query: { page: number; limit: number }) {
  const match = {
    managerId: user.id,
    status: "completed" as const,
    paymentStatus: { $in: [...OPEN_PAYMENT_STATUSES] },
  };

  const [items, total] = await Promise.all([
    collections
      .bookings()
      .aggregate([
        { $match: match },
        { $sort: { completedAt: 1, _id: 1 } }, // longest waiting first
        { $skip: getSkip(query.page, query.limit) },
        { $limit: query.limit },
        {
          $project: {
            packageId: 1,
            packageName: "$packageSnapshot.name",
            packageImage: "$packageSnapshot.image",
            customerName: 1,
            contactPhone: 1,
            eventType: 1,
            eventDate: 1,
            location: 1,
            guestCount: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
        },
      ])
      .toArray(),
    collections.bookings().countDocuments(match),
  ]);
  return { items, meta: buildMeta(total, query.page, query.limit) };
}

export async function getTransaction(id: ObjectId, user: AuthUser) {
  const txn = await collections.transactions().findOne({ _id: id });

  const allowed =
    txn &&
    (user.role === "admin" ||
      (user.role === "manager" && txn.managerId === user.id) ||
      (user.role === "customer" && txn.customerId === user.id));
  if (!txn || !allowed) throw ApiError.notFound("Transaction not found"); // 404 so ids can't be probed

  return {
    _id: txn._id,
    transactionId: txn.transactionId,
    bookingId: txn.bookingId,
    packageName: txn.packageName,
    customerName: txn.customerName,
    ...(user.role !== "customer" ? { customerEmail: txn.customerEmail } : {}),
    amount: txn.amount,
    currency: txn.currency,
    method: txn.method,
    methodDetail: txn.methodDetail,
    status: txn.status,
    failureReason: txn.failureReason,
    receiptUrl: txn.receiptUrl,
    paidAt: txn.paidAt,
    createdAt: txn.createdAt,
  };
}
