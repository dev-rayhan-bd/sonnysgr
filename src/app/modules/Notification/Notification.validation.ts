import { z } from "zod";

export const updateNotificationData = z.object({
    body: z.object({
        name: z.string().optional(),
        phone: z.string().optional(),
        address: z.string().optional(),
    }),
});

/** FCM registration tokens are long opaque strings; reject obvious junk, not a fixed length. */
const registerDeviceTokenValidation = z.object({
    body: z.object({
        token: z.string().trim().min(20, "A valid device token is required").max(4096),
        platform: z.enum(["android", "ios", "web"]).optional(),
    }),
});

const removeDeviceTokenValidation = z.object({
    body: z.object({
        token: z.string().trim().min(20, "A valid device token is required").max(4096),
    }),
});

const NotificationValidations = {
    updateNotificationData,
    registerDeviceTokenValidation,
    removeDeviceTokenValidation,
};

export default NotificationValidations;