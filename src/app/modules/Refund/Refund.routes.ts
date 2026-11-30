import express from "express";
import { auth } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import { uploadRefundAttachments } from "../../middleware/multerMiddleware";
import RefundValidations from "./Refund.validation";
import RefundController from "./Refund.controller";

const RefundRouter = express.Router();

// --- Buyer ---
RefundRouter.get(
  "/eligibility/:orderId",
  auth(["Buyer"]),
  validateRequest(RefundValidations.eligibilityValidation),
  RefundController.checkRefundEligibility
);

// multipart/form-data: up to 5 photos in the "attachments" field
RefundRouter.post(
  "/request",
  auth(["Buyer"]),
  uploadRefundAttachments.array("attachments", 5),
  validateRequest(RefundValidations.createRefundRequestValidation),
  RefundController.requestRefund
);

RefundRouter.get(
  "/my-requests",
  auth(["Buyer"]),
  RefundController.getMyRefundRequests
);

// --- Retailer (static paths before buyer /:id wildcard) ---
RefundRouter.get(
  "/claims",
  auth(["Retailer"]),
  RefundController.getRetailerRefundClaims
);

RefundRouter.get(
  "/claims/:id",
  auth(["Retailer"]),
  validateRequest(RefundValidations.refundByIdValidation),
  RefundController.getRetailerRefundClaimById
);

RefundRouter.patch(
  "/claims/:id/approve",
  auth(["Retailer"]),
  validateRequest(RefundValidations.approveRefundValidation),
  RefundController.approveRefundClaim
);

RefundRouter.patch(
  "/claims/:id/reject",
  auth(["Retailer"]),
  validateRequest(RefundValidations.rejectRefundValidation),
  RefundController.rejectRefundClaim
);

// Buyer: get single refund request by id (must be after static /claims/* routes)
RefundRouter.get(
  "/:id",
  auth(["Buyer"]),
  validateRequest(RefundValidations.refundByIdValidation),
  RefundController.getRefundById
);

export default RefundRouter;
