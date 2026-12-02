import { getFirebaseMessaging } from "../config/firebase";
import type { SendResponse } from "firebase-admin/messaging";
import DeviceTokenModel from "../app/modules/Notification/DeviceToken.model";

/** FCM accepts at most 500 messages per sendEachForMulticast call. */
const FCM_BATCH_SIZE = 500;

/** Responses that mean the token is dead and should be dropped rather than retried. */
const DEAD_TOKEN_CODES = [
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
];

export interface IPushPayload {
  title: string;
  body: string;
  /** Deep-link context for the app; FCM requires every data value to be a string. */
  data?: Record<string, string | number | undefined | null>;
}

export interface IPushResult {
  sent: number;
  failed: number;
  devices: number;
  skipped?: string;
}

const stringifyData = (data: IPushPayload["data"]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data || {})) {
    if (value !== undefined && value !== null) out[key] = String(value);
  }
  return out;
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/**
 * Push a notification to every device belonging to the given users.
 *
 * Never throws: push is a best-effort second channel next to the stored notification and the
 * socket emit, so a Firebase outage or a bad token must not fail the business flow that
 * triggered it. Callers get counts back and can ignore them.
 */
export const sendPushToUsers = async (
  userIds: (string | { toString(): string })[],
  payload: IPushPayload
): Promise<IPushResult> => {
  const messaging = getFirebaseMessaging();
  if (!messaging) {
    return { sent: 0, failed: 0, devices: 0, skipped: "push not configured" };
  }

  const ids = [...new Set(userIds.map(String))].filter(Boolean);
  if (!ids.length) return { sent: 0, failed: 0, devices: 0, skipped: "no recipients" };

  try {
    const devices = await DeviceTokenModel.find({ userId: { $in: ids } })
      .select("token")
      .lean<{ token: string }[]>();

    const tokens = [...new Set(devices.map((d) => d.token))];
    if (!tokens.length) return { sent: 0, failed: 0, devices: 0, skipped: "no registered devices" };

    const data = stringifyData(payload.data);
    let sent = 0;
    let failed = 0;
    const deadTokens: string[] = [];

    for (const batch of chunk(tokens, FCM_BATCH_SIZE)) {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title: payload.title, body: payload.body },
        data,
        android: { priority: "high", notification: { sound: "default" } },
        apns: { payload: { aps: { sound: "default", badge: 1 } } },
      });

      sent += response.successCount;
      failed += response.failureCount;

      response.responses.forEach((result: SendResponse, index: number) => {
        if (!result.success && DEAD_TOKEN_CODES.includes(result.error?.code || "")) {
          deadTokens.push(batch[index]);
        }
      });
    }

    // Uninstalled apps and rotated tokens would otherwise pile up and slow every later send
    if (deadTokens.length) {
      await DeviceTokenModel.deleteMany({ token: { $in: deadTokens } });
    }

    return { sent, failed, devices: tokens.length };
  } catch (error) {
    console.error("[PUSH] send failed:", (error as Error).message);
    return { sent: 0, failed: 0, devices: 0, skipped: "send error" };
  }
};

/** Register (or re-point) a device token for the signed-in user. */
export const registerDeviceToken = async (
  userId: string,
  role: string,
  token: string,
  platform: "android" | "ios" | "web" = "android"
) => {
  // Upsert on the token: handing a phone to another account moves the token to them
  // instead of leaving the previous owner receiving that device's notifications.
  return await DeviceTokenModel.findOneAndUpdate(
    { token },
    { $set: { userId, role, platform, lastSeenAt: new Date() } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
};

/** Drop a token on logout so the device stops receiving that user's notifications. */
export const removeDeviceToken = async (token: string) => {
  const { deletedCount } = await DeviceTokenModel.deleteOne({ token });
  return deletedCount > 0;
};

export default { sendPushToUsers, registerDeviceToken, removeDeviceToken };
