import { NotificationModel } from "../app/modules/Notification/Notification.model";
import { getIO } from "../socket/socket.connection";
import { ENUM_NOTIFICATION_TYPE } from "../utilities/enum";
import { sendPushToUsers } from "./push";

// Create and broadcast new notification
class NotificationService {
  async createNotification(payload: {
    toId: string;
    toModel: string;
    title: string;
    description?: string;
    message?: string;
    type: string;
    referenceId?: string;
    referenceModel?: string;
    metadata?: any;
    metaData?: any;
  }) {
    // The schema field is `metaData`; nearly every caller writes `metadata`, which Mongoose
    // silently drops in strict mode. Normalise here so no caller loses its payload.
    const { metadata, metaData, ...rest } = payload;
    const notification = await NotificationModel.create({
      ...rest,
      metaData: metaData ?? metadata ?? {},
    });

    // Emit real-time event & notification badge count
    try {
      const io = getIO();
      // 🔥 Emit to specific user room
      io.to(payload.toId).emit("new-notification", notification);

      // 🔥 Emit updated unread notification count badge in real-time
      const unreadNotificationCount = await NotificationModel.countDocuments({
        toId: payload.toId,
        isSeen: false,
      });
      io.to(payload.toId).emit("notification_badge_count", {
        unreadNotificationCount,
      });
    } catch (err) {
      // Non-blocking socket error
    }

    // Push reaches the phone when the app is closed, which the socket above cannot.
    // Deliberately not awaited: a slow or failing Firebase call must never hold up the
    // order, offer or payment flow that created this notification.
    sendPushToUsers([payload.toId], {
      title: payload.title,
      body: payload.description || payload.message || "",
      data: {
        type: payload.type,
        notificationId: String(notification._id),
        referenceId: payload.referenceId,
        referenceModel: payload.referenceModel,
      },
    }).catch((err) => console.error("[PUSH] notification push failed:", err?.message));

    return notification;
  }
}

export default new NotificationService();
