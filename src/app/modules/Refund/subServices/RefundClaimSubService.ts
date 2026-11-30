import mongoose from "mongoose";
import { StatusCodes } from "http-status-codes";
import AppError from "../../../errors/AppError";
import RefundRequestModel from "../Refund.model";
import notification from "../../../../helper/notification";
import { ENUM_NOTIFICATION_TYPE } from "../../../../utilities/enum";

const orderLookup: mongoose.PipelineStage.FacetPipelineStage[] = [
  {
    $lookup: {
      from: "orders",
      localField: "orderId",
      foreignField: "_id",
      pipeline: [{ $project: { orderNumber: 1, totalAmount: 1, orderStatus: 1, createdAt: 1 } }],
      as: "order",
    },
  },
  { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
];

// Only this store's lines of the order, with the product snapshot taken at purchase time
const itemsLookup: mongoose.PipelineStage.FacetPipelineStage[] = [
  {
    $lookup: {
      from: "orderitems",
      let: { oid: "$orderId", rid: "$retailerId" },
      pipeline: [
        { $match: { $expr: { $and: [{ $eq: ["$orderId", "$$oid"] }, { $eq: ["$retailerId", "$$rid"] }] } } },
        {
          $project: {
            productId: 1,
            productName: "$productSnapshot.name",
            productImage: "$productSnapshot.image",
            brand: "$productSnapshot.brand",
            selectedSize: 1,
            quantity: 1,
            unitPrice: 1,
            totalPrice: 1,
            status: 1,
          },
        },
      ],
      as: "items",
    },
  },
];

const buyerLookup: mongoose.PipelineStage.FacetPipelineStage[] = [
  {
    $lookup: {
      from: "buyers",
      localField: "buyerId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, email: 1, phone: 1, image: 1 } }],
      as: "buyer",
    },
  },
  { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
];

const claimDetailStages = [...orderLookup, ...itemsLookup, ...buyerLookup];

export class RefundClaimSubService {
  static async getClaims(retailerId: string, query: Record<string, any>) {
    const limit = Number(query.limit) || 10;
    const page = Number(query.page) || 1;
    const skip = (page - 1) * limit;

    const matchStage: Record<string, any> = { retailerId: new mongoose.Types.ObjectId(retailerId) };
    if (query.status) matchStage.status = query.status;

    const [result] = await RefundRequestModel.aggregate([
      { $match: matchStage },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }, ...claimDetailStages],
          total: [{ $count: "count" }],
        },
      },
    ]);
    const total = result?.total?.[0]?.count ?? 0;

    return { meta: { page, limit, total }, data: result?.data ?? [] };
  }

  static async getClaimById(retailerId: string, refundId: string) {
    const [claim] = await RefundRequestModel.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(refundId),
          retailerId: new mongoose.Types.ObjectId(retailerId),
        },
      },
      ...claimDetailStages,
    ]);

    if (!claim) {
      throw new AppError(StatusCodes.NOT_FOUND, "Refund claim not found.");
    }
    return claim;
  }

  private static async findPendingClaim(retailerId: string, refundId: string) {
    const refund = await RefundRequestModel.findOne({
      _id: new mongoose.Types.ObjectId(refundId),
      retailerId: new mongoose.Types.ObjectId(retailerId),
      status: "Pending",
    });
    if (!refund) {
      throw new AppError(StatusCodes.NOT_FOUND, "Refund claim not found or already resolved.");
    }
    return refund;
  }

  static async approveClaim(retailerId: string, refundId: string, payload: { approvedAmount?: number; retailerNote?: string }) {
    const refund = await this.findPendingClaim(retailerId, refundId);
    const requested = refund.requestedAmount ?? 0;
    if (payload.approvedAmount !== undefined && payload.approvedAmount > requested) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `Approved amount cannot exceed the requested amount ($${requested.toFixed(2)}).`
      );
    }
    refund.status = "Approved";
    refund.approvedAmount = payload.approvedAmount ?? requested;
    refund.retailerNote = payload.retailerNote || "";
    refund.resolvedAt = new Date();
    await refund.save();
    notification.createNotification({
      toId: refund.buyerId.toString(),
      toModel: "Buyer",
      title: "Your refund request has been approved.",
      description: `Your refund of $${refund.approvedAmount?.toFixed(2)} has been approved.`,
      type: ENUM_NOTIFICATION_TYPE.REFUND_APPROVED,
      referenceId: refund._id,
      referenceModel: "RefundRequest",
      metadata: {},
    }).catch(() => {});
    return refund;
  }

  static async rejectClaim(retailerId: string, refundId: string, payload: { retailerNote?: string }) {
    const refund = await this.findPendingClaim(retailerId, refundId);
    refund.status = "Rejected";
    refund.retailerNote = payload.retailerNote || "";
    refund.resolvedAt = new Date();
    await refund.save();
    notification.createNotification({
      toId: refund.buyerId.toString(),
      toModel: "Buyer",
      title: "Your refund request has been rejected.",
      description: payload.retailerNote
        ? `Reason: ${payload.retailerNote}`
        : "Your refund request was reviewed and rejected.",
      type: ENUM_NOTIFICATION_TYPE.REFUND_REJECTED,
      referenceId: refund._id,
      referenceModel: "RefundRequest",
      metadata: {},
    }).catch(() => {});
    return refund;
  }
}
