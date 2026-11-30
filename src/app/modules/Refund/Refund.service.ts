import mongoose from "mongoose";
import AppError from "../../errors/AppError";
import { StatusCodes } from "http-status-codes";
import RefundRequestModel from "./Refund.model";
import { OrderModel, OrderItemModel } from "../Order/Order.model";
import { ENUM_ORDER_STATUS } from "../../../utilities/enum";
import { deleteFromCloud, uploadFilesToCloudUrls } from "../../../helper/cloudStorage";
import { RefundClaimSubService } from "./subServices/RefundClaimSubService";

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

  // A cancelled order that was never paid has nothing to refund
  if (order.orderStatus === ENUM_ORDER_STATUS.CANCELLED && order.paymentStatus !== "Paid") {
    return { eligible: false, reason: "This order was cancelled before payment was collected. There is no charge to refund." };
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

const createRefundRequest = async (
  buyerId: string,
  payload: { orderId: string; reason: string; description?: string; requestedAmount?: number | string },
  files: Express.Multer.File[] = []
) => {
  const { orderId, reason, description } = payload;

  const eligibility = await getEligibility(buyerId, orderId);
  if (!eligibility.eligible) {
    throw new AppError(StatusCodes.BAD_REQUEST, eligibility.reason!);
  }

  const order: any = eligibility.order;
  const requestedAmount =
    payload.requestedAmount !== undefined && payload.requestedAmount !== "" ? Number(payload.requestedAmount) : order.totalAmount;
  if (requestedAmount > order.totalAmount) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      `Requested amount cannot exceed the order total ($${Number(order.totalAmount).toFixed(2)}).`
    );
  }

  const firstItem = (await OrderItemModel.findOne({ orderId: order._id }).select("retailerId").lean()) as any;
  const retailerId = order.retailerId || firstItem?.retailerId;
  if (!retailerId) {
    throw new AppError(StatusCodes.BAD_REQUEST, "This order has no store to send the refund request to.");
  }

  const attachments = await uploadFilesToCloudUrls(files, "refunds");
  try {
    return await RefundRequestModel.create({
      orderId: new mongoose.Types.ObjectId(orderId),
      buyerId: new mongoose.Types.ObjectId(buyerId),
      retailerId,
      reason,
      description: description || "",
      requestedAmount,
      attachments,
      status: "Pending",
    });
  } catch (error) {
    await Promise.all(attachments.map((url) => deleteFromCloud(url).catch(() => {})));
    throw error;
  }
};

const orderSummaryLookup: mongoose.PipelineStage.FacetPipelineStage[] = [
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

const getMyRefundRequests = async (buyerId: string, query: Record<string, any>) => {
  const limit = Number(query.limit) || 10;
  const page = Number(query.page) || 1;
  const skip = (page - 1) * limit;

  const matchStage: Record<string, any> = { buyerId: new mongoose.Types.ObjectId(buyerId) };
  if (query.status) matchStage.status = query.status;

  const [result] = await RefundRequestModel.aggregate([
    { $match: matchStage },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        data: [{ $skip: skip }, { $limit: limit }, ...orderSummaryLookup],
        total: [{ $count: "count" }],
      },
    },
  ]);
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
    ...orderSummaryLookup,
  ]);

  if (!refund) {
    throw new AppError(StatusCodes.NOT_FOUND, "Refund request not found.");
  }

  return refund;
};

const RefundServices = {
  getEligibility,
  createRefundRequest,
  getMyRefundRequests,
  getRefundById,
  getRetailerRefundClaims: RefundClaimSubService.getClaims.bind(RefundClaimSubService),
  getRetailerRefundClaimById: RefundClaimSubService.getClaimById.bind(RefundClaimSubService),
  approveRefundClaim: RefundClaimSubService.approveClaim.bind(RefundClaimSubService),
  rejectRefundClaim: RefundClaimSubService.rejectClaim.bind(RefundClaimSubService),
};

export default RefundServices;
