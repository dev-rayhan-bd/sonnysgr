import { model, models, Schema, Model } from "mongoose";

/**
 * One row per device a user is signed in on, holding its Firebase (FCM) registration token.
 *
 * A token identifies a device, not a person: the same phone handed to another account must
 * move with it, so `token` is unique and re-registering it simply re-points it at the new
 * owner. Tokens also rotate and expire, so FCM's "not registered" responses prune them here.
 */
export interface IDeviceToken {
  userId: Schema.Types.ObjectId;
  role: string;
  token: string;
  platform: "android" | "ios" | "web";
  lastSeenAt: Date;
}

const DeviceTokenSchema = new Schema<IDeviceToken>(
  {
    // The profile id carried in the JWT, matching how notifications and socket rooms are keyed
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    role: { type: String, required: true },
    token: { type: String, required: true, unique: true },
    platform: { type: String, enum: ["android", "ios", "web"], default: "android" },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Every send resolves "the tokens for these users" first
DeviceTokenSchema.index({ userId: 1, token: 1 });

export const DeviceTokenModel: Model<IDeviceToken> =
  (models.DeviceToken as Model<IDeviceToken>) ||
  model<IDeviceToken>("DeviceToken", DeviceTokenSchema);

export default DeviceTokenModel;
