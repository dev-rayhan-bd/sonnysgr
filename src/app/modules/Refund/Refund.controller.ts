import { Request, Response } from "express";
import catchAsync from "../../../utilities/catchasync";
import sendResponse from "../../../utilities/sendResponse";
import { AuthRequest } from "../../../interface/authRequest";
import RefundServices from "./Refund.service";
import { StatusCodes } from "http-status-codes";

const checkRefundEligibility = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.getEligibility(user.profileId, req.params.orderId as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund eligibility checked.",
    data: result,
  });
});

const requestRefund = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const result = await RefundServices.createRefundRequest(user.profileId, req.body, files);

  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: "Refund request submitted successfully.",
    data: result,
  });
});

const getMyRefundRequests = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.getMyRefundRequests(user.profileId, req.query);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund requests retrieved.",
    meta: {
      page: result.meta.page,
      limit: result.meta.limit,
      total: result.meta.total,
      totalPage: Math.ceil(result.meta.total / result.meta.limit),
    },
    data: result.data,
  });
});

const getRefundById = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.getRefundById(user.profileId, req.params.id as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund request retrieved.",
    data: result,
  });
});

const getRetailerRefundClaims = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.getRetailerRefundClaims(user.profileId, req.query);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund claims retrieved.",
    meta: {
      page: result.meta.page,
      limit: result.meta.limit,
      total: result.meta.total,
      totalPage: Math.ceil(result.meta.total / result.meta.limit),
    },
    data: result.data,
  });
});

const getRetailerRefundClaimById = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.getRetailerRefundClaimById(user.profileId, req.params.id as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund claim retrieved.",
    data: result,
  });
});

const approveRefundClaim = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.approveRefundClaim(user.profileId, req.params.id as string, req.body);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund claim approved.",
    data: result,
  });
});

const rejectRefundClaim = catchAsync(async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const result = await RefundServices.rejectRefundClaim(user.profileId, req.params.id as string, req.body);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: "Refund claim rejected.",
    data: result,
  });
});

const RefundController = {
  checkRefundEligibility,
  requestRefund,
  getMyRefundRequests,
  getRefundById,
  getRetailerRefundClaims,
  getRetailerRefundClaimById,
  approveRefundClaim,
  rejectRefundClaim,
};

export default RefundController;
