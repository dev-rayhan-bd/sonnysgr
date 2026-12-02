import fs from "fs";
import path from "path";
import { App, cert, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging, Messaging } from "firebase-admin/messaging";

/**
 * Firebase Admin, used only to deliver push notifications.
 *
 * The service account is read from, in order:
 *   1. FIREBASE_SERVICE_ACCOUNT        — the whole JSON inline (how most hosts inject secrets)
 *   2. FIREBASE_SERVICE_ACCOUNT_PATH   — a path to the JSON file
 *   3. ./firebase-admin-config.json    — the local development default
 *
 * A missing or malformed credential must never stop the server: push is an extra channel,
 * and every notification is still written to the database and emitted over the socket.
 * In that case push is simply disabled and the reason is logged once at boot.
 */

let app: App | null = null;
let disabledReason: string | null = null;

const readServiceAccount = (): Record<string, string> | null => {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (inline) {
    try {
      return JSON.parse(inline);
    } catch {
      disabledReason = "FIREBASE_SERVICE_ACCOUNT is not valid JSON";
      return null;
    }
  }

  const file = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
    ? path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
    : path.resolve(process.cwd(), "firebase-admin-config.json");

  if (!fs.existsSync(file)) {
    disabledReason = `no service account found (looked for ${file})`;
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    disabledReason = `service account at ${file} is not valid JSON`;
    return null;
  }
};

const init = (): App | null => {
  if (app) return app;
  if (disabledReason) return null;

  if (getApps().length > 0) {
    app = getApps()[0];
    return app;
  }

  const serviceAccount = readServiceAccount();
  if (!serviceAccount) return null;

  if (!serviceAccount.project_id || !serviceAccount.private_key || !serviceAccount.client_email) {
    disabledReason = "service account is missing project_id, client_email or private_key";
    return null;
  }

  try {
    app = initializeApp({
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        // Hosts that inject the key through an env var turn real newlines into "\n"
        privateKey: serviceAccount.private_key.replace(/\\n/g, "\n"),
      }),
    });
    return app;
  } catch (error) {
    disabledReason = (error as Error).message;
    return null;
  }
};

/** The Messaging client, or null when push is not configured. Callers must handle null. */
export const getFirebaseMessaging = (): Messaging | null => {
  const instance = init();
  return instance ? getMessaging(instance) : null;
};

export const isPushConfigured = (): boolean => init() !== null;

/** Called once at boot so the log says plainly whether push is live. */
export const reportPushStatus = (): void => {
  if (init()) {
    console.log("🔔 Push notifications enabled (Firebase Admin).");
  } else {
    console.warn(`🔕 Push notifications disabled: ${disabledReason}.`);
  }
};

export default getFirebaseMessaging;
