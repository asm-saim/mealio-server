import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { closeDB, collections, connectDB } from "../config/db.js";
import type { Booking, BookingStatus, PaymentStatus, Transaction } from "../types/models.js";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const rand = (n: number) => Math.floor(Math.random() * n);
const pick = <T>(list: T[]) => list[rand(list.length)];
const EVENT_TYPES = ["Wedding", "Corporate Event", "Birthday Party", "Outdoor Event", "Family Gathering"];
const utcMidnight = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

async function clear() {
  const [b, t] = await Promise.all([
    collections.bookings().deleteMany({ isDemo: true }),
    collections.transactions().deleteMany({ isDemo: true }),
  ]);
  console.log(`Removed ${b.deletedCount} demo bookings and ${t.deletedCount} demo transactions`);
}

async function seed() {
  await clear(); // re-running replaces the previous demo data instead of adding to it

  const customers = await collections
    .users()
    .find({ $or: [{ role: "customer" }, { role: { $exists: false } }], isActive: { $ne: false } })
    .limit(5)
    .toArray();
  const packages = await collections.packages().find({ isDeleted: false, visibility: "published" }).toArray();
  if (!customers.length) throw new Error("No customer accounts found. Register at least one customer first.");
  if (!packages.length) throw new Error('No packages found. Run "npm run db:seed" first.');

  const categoryNames = new Map(
    (await collections.categories().find().toArray()).map((c) => [String(c._id), c.name])
  );

  const now = Date.now();
  const bookings: Booking[] = [];
  const transactions: Transaction[] = [];

  for (let i = 0; i < 48; i++) {
    const pkg = pick(packages);
    const customer = pick(customers);
    const customerId = String(customer._id);

    const maxGuests = Math.floor(900_000 / pkg.pricePerPerson); // stay under the online payment limit
    if (maxGuests < pkg.minGuests) continue;
    const guestCount = Math.min(pkg.minGuests + rand(60), maxGuests);
    const totalAmount = pkg.pricePerPerson * guestCount;

    // Requested within the last ~6 months, the event follows 1 to 5 weeks later
    const createdAt = new Date(now - (rand(175) + 1) * DAY);
    const eventDate = utcMidnight(new Date(createdAt.getTime() + (7 + rand(28)) * DAY));
    const past = eventDate.getTime() < now - DAY;
    const roll = Math.random();

    const status: BookingStatus = past
      ? roll < 0.72
        ? "completed"
        : roll < 0.86
          ? "cancelled"
          : "rejected"
      : roll < 0.5
        ? "pending"
        : "confirmed";

    const completedAt = new Date(eventDate.getTime() + 18 * HOUR);
    const recent = eventDate.getTime() > now - 21 * DAY;
    // Old events are paid. A few recent ones are still waiting for payment.
    const paid = status === "completed" && (!recent || Math.random() < 0.7);
    const paymentStatus: PaymentStatus = paid ? "paid" : "unpaid";
    const paidAt = new Date(Math.min(now - HOUR, completedAt.getTime() + (1 + rand(3)) * DAY));

    const history: Booking["statusHistory"] = [{ status: "pending", at: createdAt, by: customerId }];
    if (status === "cancelled") {
      history.push({ status, at: new Date(createdAt.getTime() + 5 * HOUR), by: customerId });
    } else if (status === "rejected") {
      history.push({ status, at: new Date(createdAt.getTime() + 5 * HOUR), by: pkg.managerId });
    } else if (status !== "pending") {
      history.push({ status: "confirmed", at: new Date(createdAt.getTime() + 2 * HOUR), by: pkg.managerId });
      if (status === "completed") {
        history.push(
          { status: "preparation", at: new Date(eventDate.getTime() - 12 * HOUR), by: pkg.managerId },
          { status: "in_progress", at: new Date(eventDate.getTime() + 10 * HOUR), by: pkg.managerId },
          { status: "completed", at: completedAt, by: pkg.managerId }
        );
      }
    }

    const _id = new ObjectId();
    bookings.push({
      _id,
      packageId: pkg._id,
      packageSnapshot: {
        name: pkg.name,
        image: pkg.image,
        category: categoryNames.get(String(pkg.categoryId)) ?? "Catering",
        pricePerPerson: pkg.pricePerPerson,
        minGuests: pkg.minGuests,
        menuItems: pkg.menuItems,
      },
      customerId,
      customerName: customer.name,
      customerEmail: customer.email,
      contactPhone: "01700000000",
      managerId: pkg.managerId,
      eventType: pick(EVENT_TYPES),
      eventDate,
      location: "Demo venue, Dhaka",
      guestCount,
      totalAmount,
      status,
      paymentStatus,
      statusHistory: history,
      ...(status === "completed" ? { completedAt } : {}),
      ...(paid ? { paidAt } : {}),
      isDemo: true,
      createdAt,
      updatedAt: paid ? paidAt : (history.at(-1)?.at ?? createdAt),
    });

    if (paid) {
      transactions.push({
        transactionId: `TXN-DEMO-${randomBytes(4).toString("hex").toUpperCase()}`,
        bookingId: _id,
        customerId,
        customerName: customer.name,
        customerEmail: customer.email,
        managerId: pkg.managerId,
        packageName: pkg.name,
        amount: totalAmount,
        currency: "BDT",
        gatewayName: "stripe",
        gatewayAmount: totalAmount * 100,
        gatewayCurrency: "bdt",
        method: "card",
        methodDetail: "Visa •••• 4242",
        status: "paid",
        paidAt,
        isDemo: true,
        createdAt: paidAt,
        updatedAt: paidAt,
      });
    }
  }

  await collections.bookings().insertMany(bookings);
  if (transactions.length) await collections.transactions().insertMany(transactions);

  const byStatus = bookings.reduce<Record<string, number>>((acc, b) => {
    acc[b.status] = (acc[b.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`Created ${bookings.length} demo bookings and ${transactions.length} paid transactions`, byStatus);
}

async function run() {
  await connectDB();
  if (process.argv.includes("clear")) await clear();
  else await seed();
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDB);