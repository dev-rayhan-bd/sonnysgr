import { model, Schema, models } from "mongoose";
import { IDrop } from "./Drop.interface";

const DropSchema = new Schema<IDrop>(
  {
    // Owning retailer (profile id). Each retailer runs at most one drop at a time.
    retailerId: { type: Schema.Types.ObjectId, ref: "Retailer", required: true, index: true },
    dropImages: { type: [String], default: [] },
    name: { type: String, required: true },
    brand: { type: String, required: true },
    category: { type: String, required: true },
    realeaseDate: { type: Date, required: true },
    time: { type: String, required: true },
    timezone: { type: String, required: true },
    vipEalryAccess: { type: Boolean, default: false },
    earlyMinustes: { type: Number, default: 0 },
    raffledrop: { type: Boolean, default: false },
    maximumEntries: { type: Number, default: 0 },
    // Admin moderation (Module 19.4)
    approvalStatus: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    rejectionReason: { type: String, default: "" },
    stockAvailablity: {
      availablePairs: { type: Number, default: 0 },
      estimatedDemand: { type: String, default: "" },
      staus: {
        type: String,
        enum: ["upcomming", "live", "closed"],
        default: "upcomming",
      },
    },
  },
  { timestamps: true }
);

const DropModel = models.Drop || model<IDrop>("Drop", DropSchema);

// Stores buyer reminder subscriptions for drops
const DropReminderSchema = new Schema(
  {
    dropId: { type: Schema.Types.ObjectId, ref: "Drop", required: true, index: true },
    buyerId: { type: Schema.Types.ObjectId, ref: "Buyer", required: true, index: true },
    remindAt: { type: Date, default: null },
    notifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
DropReminderSchema.index({ dropId: 1, buyerId: 1 }, { unique: true });
DropReminderSchema.index({ notifiedAt: 1, remindAt: 1 });
export const DropReminderModel = models.DropReminder || model("DropReminder", DropReminderSchema);

export default DropModel;
