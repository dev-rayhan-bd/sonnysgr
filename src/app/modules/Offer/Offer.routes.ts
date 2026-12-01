import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import OfferController from "./Offer.controller";
import OfferValidations from "./Offer.validation";

const OfferRouter = express.Router();

// Retailer: Submit purchase offer on customer locker item with 5% transparent fee deduction
OfferRouter.post(
  "/send-offer",
  auth(["Retailer"]),
  validateRequest(OfferValidations.sendOfferValidation),
  OfferController.sendOffer
);

// Retailer: Retract pending offer prior to seller acceptance
OfferRouter.post(
  "/withdraw-offer/:id",
  auth(["Retailer"]),
  validateRequest(OfferValidations.withdrawOfferValidation),
  OfferController.withdrawOffer
);

// Multi-round negotiation: Submit counter-offer with transparent 5% fee recalculation
OfferRouter.post(
  "/counter-offer/:id",
  authorizeUser,
  validateRequest(OfferValidations.counterOfferValidation),
  OfferController.counterOffer
);

// Accept deal: Generates 6-digit drop-off verification code and locks locker item
OfferRouter.post(
  "/accept-offer/:id",
  authorizeUser,
  validateRequest(OfferValidations.acceptOfferValidation),
  OfferController.acceptOffer
);

// Decline offer
OfferRouter.post(
  "/decline-offer/:id",
  authorizeUser,
  validateRequest(OfferValidations.declineOfferValidation),
  OfferController.declineOffer
);

// In-Store Drop-off: Retailer verifies 6-digit code, credits seller payout, and optionally syncs store inventory
OfferRouter.post(
  "/verify-dropoff",
  auth(["Retailer"]),
  validateRequest(OfferValidations.verifyDropoffValidation),
  OfferController.verifyDropoffAndSettle
);

// Retailer: View sent offers tabbed by status
OfferRouter.get(
  "/my-sent-offers",
  auth(["Retailer"]),
  validateRequest(OfferValidations.offerListQueryValidation),
  OfferController.getMySentOffers
);

// Buyer / Reseller: View inbound store purchase offers on items they sell (Offer.sellerRole is Buyer | Reseller)
OfferRouter.get(
  "/inbound-requests",
  auth(["Buyer", "Reseller"]),
  validateRequest(OfferValidations.offerListQueryValidation),
  OfferController.getInboundOffers
);

// Offer Details with 5% fee calculation, price comparison and timeline (participants only)
OfferRouter.get(
  "/details/:id",
  authorizeUser,
  validateRequest(OfferValidations.offerDetailsValidation),
  OfferController.getOfferDetailsById
);

export default OfferRouter;
