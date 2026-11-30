import { model, Schema, models } from "mongoose";
import { IRefundRequest } from "./Refund.interface";

const RefundRequestSchema = new Schema<IRefundRequest>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    buyerId: { type: Schema.Types.ObjectId, ref: "Buyer", required: true, index: true },
    retailerId: { type: Schema.Types.ObjectId, ref: "Retailer", required: true, index: true },
    reason: {
      type: String,
      enum: ["Item not as described", "Wrong item received", "Damaged item", "Never received", "Changed my mind", "Other"],
      required: true,
    },
    description: { type: String, default: "" },
    attachments: { type: [String], default: [] },
    requestedAmount: { type: Number, default: null },
    approvedAmount: { type: Number, default: null },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    retailerNote: { type: String, default: "" },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One refund request per order
RefundRequestSchema.index({ orderId: 1 }, { unique: true });

const RefundRequestModel = models.RefundRequest || model<IRefundRequest>("RefundRequest", RefundRequestSchema);

export default RefundRequestModel;
