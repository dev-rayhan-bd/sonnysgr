import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import NotificationValidations from "./Notification.validation";
import NotificationController from "./Notification.controller";

const notificationRouter = express.Router();

// --- Push device registration (any signed-in role) ---
notificationRouter.post(
  "/register-device",
  authorizeUser,
  validateRequest(NotificationValidations.registerDeviceTokenValidation),
  NotificationController.registerDeviceTokenController
);

notificationRouter.post(
  "/unregister-device",
  authorizeUser,
  validateRequest(NotificationValidations.removeDeviceTokenValidation),
  NotificationController.removeDeviceTokenController
);

notificationRouter.get(
  "/get-all-notification",
  authorizeUser,
  NotificationController.getAllNotification
);

notificationRouter.patch(
  "/make-notification-seen/:id",
  authorizeUser,
  NotificationController.makeNotificationSeen
);

notificationRouter.patch(
  "/make-all-seen",
  authorizeUser,
  NotificationController.makeAllNotificationSeen
);

notificationRouter.patch(
  "/make-unread/:id",
  authorizeUser,
  NotificationController.makeNotificationUnread
);

notificationRouter.delete(
  "/delete-notification/:id",
  authorizeUser,
  NotificationController.deleteNotification
);

// Dashboard / Admin notifications
notificationRouter.get(
  "/get-admin-notification",
  auth(["Admin", "Super_Admin"]),
  NotificationController.getAllAdminNotification
);

notificationRouter.delete(
  "/delete-admin-notification/:id",
  auth(["Admin", "Super_Admin"]),
  NotificationController.deleteAdminNotification
);

notificationRouter.patch(
  "/make-admin-notification-seen/:id",
  auth(["Admin", "Super_Admin"]),
  NotificationController.makeAdminNotificationSeen
);

export default notificationRouter;
