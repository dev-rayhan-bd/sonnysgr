import { Types } from "mongoose";

export interface IRefundRequest {
  _id?: Types.ObjectId;
  orderId: Types.ObjectId;
  buyerId: Types.ObjectId;
  retailerId: Types.ObjectId;
  reason: string;
  description?: string;
  attachments?: string[];
  requestedAmount?: number;
  approvedAmount?: number;
  status: "Pending" | "Approved" | "Rejected";
  retailerNote?: string;
  resolvedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}
