
import { closeDB, collections, connectDB } from "../config/db.js";

async function run() {
  await connectDB();

  await collections.categories().createIndex({ slug: 1 }, { unique: true });

  const packages = collections.packages();
  await packages.createIndex({ managerId: 1, isDeleted: 1 });
  await packages.createIndex({ categoryId: 1, pricePerPerson: 1 });
  await packages.createIndex({ isDeleted: 1, visibility: 1, createdAt: -1 });
  await packages.createIndex({ isFeatured: 1 });

  const bookings = collections.bookings();
  await bookings.createIndex({ customerId: 1, createdAt: -1 });
  await bookings.createIndex({ managerId: 1, status: 1 });
  await bookings.createIndex({ packageId: 1 });
  await bookings.createIndex({ eventDate: 1 });

  const transactions = collections.transactions();
  await transactions.createIndex({ transactionId: 1 }, { unique: true });
  await transactions.createIndex({ bookingId: 1 });

  // Database-level guarantee: only ONE successful payment per booking
  await transactions.createIndex(
    { bookingId: 1 },
    {
      unique: true,
      partialFilterExpression: { status: "paid" },
      name: "one_paid_transaction_per_booking",
    }
  );

  await collections.reviews().createIndex({ bookingId: 1 }, { unique: true });
  await collections.reviews().createIndex({ packageId: 1 });

  await collections.notifications().createIndex({ userId: 1, createdAt: -1 });

  // Additional booking indexes
  await bookings.createIndex({ managerId: 1, eventDate: 1 });
  await bookings.createIndex({ managerId: 1, createdAt: -1 });

  // Notification read-status index
  await collections.notifications().createIndex({ userId: 1, isRead: 1 });

  console.log("Indexes created");
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDB);
