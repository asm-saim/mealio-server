import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";
import type {
  Booking,
  CateringPackage,
  Category,
  ContactMessage,
  Notification,
  Review,
  Transaction,
} from "../types/models.js";

// Cached on globalThis so warm serverless invocations (and dev reloads) reuse the pool.
declare global {
  // eslint-disable-next-line no-var
  var _mealioMongo: { client?: MongoClient; promise?: Promise<MongoClient> } | undefined;
}
const cache = (globalThis._mealioMongo ??= {});

export async function connectDB(): Promise<Db> {
  if (!cache.promise) {
    cache.promise = new MongoClient(env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    }).connect();
  }
  try {
    cache.client = await cache.promise;
  } catch (err) {
    cache.promise = undefined; // allow a retry on the next request
    throw err;
  }
  return cache.client.db(); // database name comes from the URI
}

export function getDb(): Db {
  if (!cache.client) throw new Error("Database not connected. Call connectDB() first.");
  return cache.client.db();
}

export async function closeDB() {
  await cache.client?.close();
  cache.client = undefined;
  cache.promise = undefined;
}

// Collection helpers. "user" is owned by Better Auth (the Next.js app) and read-mostly here.
export const collections = {
  users: () => getDb().collection("user"),
  categories: () => getDb().collection<Category>("categories"),
  packages: () => getDb().collection<CateringPackage>("packages"),
  bookings: () => getDb().collection<Booking>("bookings"),
  transactions: () => getDb().collection<Transaction>("transactions"),
  reviews: () => getDb().collection<Review>("reviews"),
  notifications: () => getDb().collection<Notification>("notifications"),
  contacts: () => getDb().collection<ContactMessage>("contacts"),
};