import { AuthRequest } from "../../../interface/authRequest";
import catchAsync from "../../../utilities/catchasync";
import sendResponse from "../../../utilities/sendResponse";
import NotificationServices from "./Notification.service";
import { registerDeviceToken, removeDeviceToken } from "../../../helper/push";

const getAllNotification = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;

  const result: any = await NotificationServices.getAllNotificationService(user, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Retrieved all notification.",
    meta: result.meta,
    data: result.notifications,
  });
});

const deleteNotification = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await NotificationServices.deleteNotification(req.params.id, user.profileId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Notification deleted.",
    data: result,
  });
});

const getAllAdminNotification = catchAsync(async (req, res) => {
  const result = await NotificationServices.getAllAdminNotificationService();

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Retrieved all notification.",
    data: result,
  });
});

const deleteAdminNotification = catchAsync(async (req, res) => {
  const result = await NotificationServices.deleteAdminNotification(req.params.id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Deleted notification.",
    data: result,
  });
});

const makeNotificationSeen = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await NotificationServices.makeNotificationSeen(req.params.id, user.profileId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Notification marked as seen.",
    data: result,
  });
});

const makeAllNotificationSeen = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await NotificationServices.makeAllNotificationSeen(user);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "All notifications marked as seen.",
    data: result,
  });
});

const makeAdminNotificationSeen = catchAsync(async (req, res) => {
  const result = await NotificationServices.makeAdminNotificationSeen(req.params.id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Admin Notification marked as seen.",
    data: result,
  });
});

const makeNotificationUnread = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await NotificationServices.makeNotificationUnread(req.params.id, user.profileId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Notification marked as unread.",
    data: result,
  });
});

/**
 * The app calls this after sign-in and whenever Firebase rotates its token, so the backend
 * knows which devices to push to. Without it a user has a notification feed but a silent phone.
 */
const registerDeviceTokenController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const { token, platform } = req.body;

  const result = await registerDeviceToken(user.profileId, user.role, token, platform);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Device registered for push notifications.",
    data: { _id: result?._id, platform: result?.platform },
  });
});

/** Called on logout so the device stops receiving this account's notifications. */
const removeDeviceTokenController = catchAsync(async (req, res) => {
  const removed = await removeDeviceToken(req.body.token);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: removed ? "Device unregistered." : "Device was not registered.",
    data: null,
  });
});

const NotificationController = {
  registerDeviceTokenController,
  removeDeviceTokenController,
  getAllNotification,
  deleteNotification,
  getAllAdminNotification,
  deleteAdminNotification,
  makeNotificationSeen,
  makeNotificationUnread,
  makeAllNotificationSeen,
  makeAdminNotificationSeen,
};

export default NotificationController;
