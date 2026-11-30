import mongoose from "mongoose";
import AppError from "../../errors/AppError";
import { StatusCodes } from "http-status-codes";
import { IJwtPayload } from "../../../interface/jwt.interface";
import RefundRequestModel from "./Refund.model";
import { OrderModel, OrderItemModel } from "../Order/Order.model";
import { ENUM_ORDER_STATUS } from "../../../utilities/enum";

const REFUND_ELIGIBILITY_DAYS = 30;

const getEligibility = async (buyerId: string, orderId: string) => {
  const order = await OrderModel.findOne({
    _id: new mongoose.Types.ObjectId(orderId),
    buyerId: new mongoose.Types.ObjectId(buyerId),
  }).lean() as any;

  if (!order) {
    return { eligible: false, reason: "Order not found." };
  }

  const eligibleStatuses = [ENUM_ORDER_STATUS.COMPLETED, ENUM_ORDER_STATUS.CANCELLED];
  if (!eligibleStatuses.includes(order.orderStatus)) {
    return { eligible: false, reason: `Order must be Completed or Cancelled to request a refund. Current status: ${order.orderStatus}.` };
  }

  const cutoff = new Date(Date.now() - REFUND_ELIGIBILITY_DAYS * 24 * 60 * 60 * 1000);
  if (order.updatedAt && order.updatedAt < cutoff) {
    return { eligible: false, reason: `Refund window of ${REFUND_ELIGIBILITY_DAYS} days has expired.` };
  }

  const existing = await RefundRequestModel.findOne({ orderId: order._id }).lean();
  if (existing) {
    return { eligible: false, reason: "A refund request already exists for this order.", existingRequest: existing };
  }

  return { eligible: true, reason: null, order };
};

const createRefundRequest = async (buyerId: string, payload: any) => {
  const { orderId, reason, description, requestedAmount, attachments } = payload;

  const eligibility = await getEligibility(buyerId, orderId);
  if (!eligibility.eligible) {
    throw new AppError(StatusCodes.BAD_REQUEST, eligibility.reason!);
  }

  const order: any = eligibility.order;

  const refund = await RefundRequestModel.create({
    orderId: new mongoose.Types.ObjectId(orderId),
    buyerId: new mongoose.Types.ObjectId(buyerId),
    retailerId: order.retailerId || ((await OrderItemModel.findOne({ orderId: order._id }).lean()) as any)?.retailerId,
    reason,
    description: description || "",
    requestedAmount: requestedAmount || order.totalAmount,
    attachments: attachments || [],
    status: "Pending",
  });

  return refund;
};

const getMyRefundRequests = async (buyerId: string, query: Record<string, any>) => {
  const limit = Number(query.limit) || 10;
  const page = Number(query.page) || 1;
  const skip = (page - 1) * limit;

  const matchStage: Record<string, any> = { buyerId: new mongoose.Types.ObjectId(buyerId) };
  if (query.status) matchStage.status = query.status;

  const pipeline: mongoose.PipelineStage[] = [
    { $match: matchStage },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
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
        ],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await RefundRequestModel.aggregate(pipeline);
  const total = result?.total?.[0]?.count ?? 0;

  return { meta: { page, limit, total }, data: result?.data ?? [] };
};

const getRefundById = async (buyerId: string, refundId: string) => {
  const [refund] = await RefundRequestModel.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(refundId),
        buyerId: new mongoose.Types.ObjectId(buyerId),
      },
    },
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
  ]);

  if (!refund) {
    throw new AppError(StatusCodes.NOT_FOUND, "Refund request not found.");
  }

  return refund;
};

// Retailer-side: list refund claims for their orders
const getRetailerRefundClaims = async (retailerId: string, query: Record<string, any>) => {
  const limit = Number(query.limit) || 10;
  const page = Number(query.page) || 1;
  const skip = (page - 1) * limit;

  const matchStage: Record<string, any> = { retailerId: new mongoose.Types.ObjectId(retailerId) };
  if (query.status) matchStage.status = query.status;

  const pipeline: mongoose.PipelineStage[] = [
    { $match: matchStage },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: "orders",
              localField: "orderId",
              foreignField: "_id",
              pipeline: [{ $project: { orderNumber: 1, totalAmount: 1, orderStatus: 1 } }],
              as: "order",
            },
          },
          { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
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
        ],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await RefundRequestModel.aggregate(pipeline);
  const total = result?.total?.[0]?.count ?? 0;

  return { meta: { page, limit, total }, data: result?.data ?? [] };
};

const approveRefundClaim = async (retailerId: string, refundId: string, payload: any) => {
  const refund = await RefundRequestModel.findOne({
    _id: new mongoose.Types.ObjectId(refundId),
    retailerId: new mongoose.Types.ObjectId(retailerId),
    status: "Pending",
  });

  if (!refund) {
    throw new AppError(StatusCodes.NOT_FOUND, "Refund claim not found or already resolved.");
  }

  refund.status = "Approved";
  refund.approvedAmount = payload.approvedAmount ?? refund.requestedAmount ?? 0;
  refund.retailerNote = payload.retailerNote || "";
  refund.resolvedAt = new Date();
  await refund.save();

  return refund;
};

const rejectRefundClaim = async (retailerId: string, refundId: string, payload: any) => {
  const refund = await RefundRequestModel.findOne({
    _id: new mongoose.Types.ObjectId(refundId),
    retailerId: new mongoose.Types.ObjectId(retailerId),
    status: "Pending",
  });

  if (!refund) {
    throw new AppError(StatusCodes.NOT_FOUND, "Refund claim not found or already resolved.");
  }

  refund.status = "Rejected";
  refund.retailerNote = payload.retailerNote || "";
  refund.resolvedAt = new Date();
  await refund.save();

  return refund;
};

const RefundServices = {
  getEligibility,
  createRefundRequest,
  getMyRefundRequests,
  getRefundById,
  getRetailerRefundClaims,
  approveRefundClaim,
  rejectRefundClaim,
};

export default RefundServices;
