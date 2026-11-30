import express from "express";
import { auth } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import RefundValidations from "./Refund.validation";
import RefundController from "./Refund.controller";

const RefundRouter = express.Router();

// --- Buyer ---
RefundRouter.get(
  "/eligibility/:orderId",
  auth(["Buyer"]),
  RefundController.checkRefundEligibility
);

RefundRouter.post(
  "/request",
  auth(["Buyer"]),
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

RefundRouter.patch(
  "/claims/:id/approve",
  auth(["Retailer"]),
  validateRequest(RefundValidations.resolveRefundValidation),
  RefundController.approveRefundClaim
);

RefundRouter.patch(
  "/claims/:id/reject",
  auth(["Retailer"]),
  validateRequest(RefundValidations.resolveRefundValidation),
  RefundController.rejectRefundClaim
);

// Buyer: get single refund request by id (must be after static /claims/* routes)
RefundRouter.get(
  "/:id",
  auth(["Buyer"]),
  RefundController.getRefundById
);

export default RefundRouter;
