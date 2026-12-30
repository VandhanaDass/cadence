import { getNotificationsCollection } from '../database/mongo.js';
import type { NotificationDoc } from '../models/schemas.js';
import { emitToUser } from '../realtime/socketServer.js';
import { generateUuid } from '../utils/crypto.js';

export async function listNotifications(userId: string) {
  const docs = await getNotificationsCollection()
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  return docs.map((n) => ({
    id: n._id,
    userId: n.userId,
    type: n.type,
    title: n.title,
    body: n.body,
    metadata: n.metadata,
    isRead: n.isRead,
    createdAt: n.createdAt,
  }));
}

export async function markNotificationRead(userId: string, notificationId: string) {
  await getNotificationsCollection().updateOne(
    { _id: notificationId, userId },
    { $set: { isRead: true } }
  );
}

export async function markAllNotificationsRead(userId: string) {
  await getNotificationsCollection().updateMany(
    { userId, isRead: false },
    { $set: { isRead: true } }
  );
}

export async function createNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}) {
  const doc: NotificationDoc = {
    _id: generateUuid(),
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    metadata: input.metadata ?? {},
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  await getNotificationsCollection().insertOne(doc);
  emitToUser(input.userId, 'notification:new', {
    id: doc._id,
    ...doc,
  });
  return doc;
}
