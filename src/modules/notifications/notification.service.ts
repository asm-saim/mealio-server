import { collections } from "../../config/db.js";
import { toObjectId } from "../../utils/objectId.js";

export async function notify(
  userId: string,
  data: { title: string; message: string; link?: string }
) {
  try {
    await collections
      .notifications()
      .insertOne({ userId, ...data, isRead: false, createdAt: new Date() });
  } catch (error) {
    // A failed notification must never break the booking flow
    console.error("Could not create notification:", error);
  }
}

export async function listNotifications(userId: string, limit: number) {
  const [items, unreadCount] = await Promise.all([
    collections.notifications().find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray(),
    collections.notifications().countDocuments({ userId, isRead: false }),
  ]);
  return { items, unreadCount };
}

export async function markRead(userId: string, id: string) {
  await collections
    .notifications()
    .updateOne({ _id: toObjectId(id), userId }, { $set: { isRead: true } });
}

export async function markAllRead(userId: string) {
  await collections
    .notifications()
    .updateMany({ userId, isRead: false }, { $set: { isRead: true } });
}