import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import parseFormData from "../../middleware/parseFormData";
import PromotionValidations from "./Promotion.validation";
import PromotionController from "./Promotion.controller";
import { uploadPromotionalImage } from "../../middleware/multerMiddleware";

const PromotionRouter = express.Router();

// Retailer creates promotional drop with 500MB max multi-image banner upload
PromotionRouter.post(
  "/send-new-promotion",
  auth(["Retailer"]),
  uploadPromotionalImage.array("promotion-image", 5),
  // Accepts the whole body in a single `data` JSON field next to the files, or flat fields
  parseFormData(),
  validateRequest(PromotionValidations.createNewPromotionValidation),
  PromotionController.createNewPromotionController
);

PromotionRouter.patch(
  "/edit-promotion/:id",
  auth(["Retailer"]),
  uploadPromotionalImage.array("promotion-image", 5),
  parseFormData(),
  validateRequest(PromotionValidations.editPromotionValidation),
  PromotionController.editPromotion
);

// Promotions screen: tab filter (All/Active/Scheduled/Draft/Ended), search, and header stats
PromotionRouter.get(
  "/get-all-promotion",
  auth(["Retailer"]),
  validateRequest(PromotionValidations.promotionListQueryValidation),
  PromotionController.getAllPreviousPromotion
);

// Same payload under the name the History screen uses
PromotionRouter.get(
  "/history",
  auth(["Retailer"]),
  validateRequest(PromotionValidations.promotionListQueryValidation),
  PromotionController.getAllPreviousPromotion
);

// Send a saved draft, now or scheduled
PromotionRouter.patch(
  "/publish-promotion/:id",
  auth(["Retailer"]),
  validateRequest(PromotionValidations.publishPromotionValidation),
  PromotionController.publishPromotionController
);

// Audience Reach Preview for "Review your promotion" UI screen
PromotionRouter.get(
  "/audience-preview",
  auth(["Retailer"]),
  PromotionController.getAudiencePreview
);

// Retailer ends an active campaign before its scheduled expiry
PromotionRouter.patch(
  "/end-promotion/:id",
  auth(["Retailer"]),
  PromotionController.endPromotionController
);

// Retailer deletes a Draft (scheduled/active/ended promotions are ended, not deleted)
PromotionRouter.delete(
  "/delete-promotion/:id",
  auth(["Retailer"]),
  validateRequest(PromotionValidations.promotionIdParamValidation),
  PromotionController.deletePromotionController
);

// Buyer gets hyper-local drops feed
PromotionRouter.get(
  "/get-buyer-promotion",
  authorizeUser,
  PromotionController.getBuyerPromotion
);

export default PromotionRouter;
