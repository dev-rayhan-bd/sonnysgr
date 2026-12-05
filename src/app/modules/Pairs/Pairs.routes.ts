import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import PairsValidations from "./Pairs.validation";
import PairsController from "./Pairs.controller";
import { uploadPairImage } from "../../middleware/multerMiddleware";

const PairsRouter = express.Router();

PairsRouter.post(
  "/add-new-pairs",
  auth(["Reseller"]),
  uploadPairImage.array("pair-image", 8),
  // validateRequest(PairsValidations.addnewPairValidationSchema),
  PairsController.addNewPairsController,
);

PairsRouter.patch(
  "/edit-pairs/:id",
  auth(["Reseller"]),
  uploadPairImage.array("pair-image", 8),
  validateRequest(PairsValidations.editPairValidationSchema),
  PairsController.editPairsController,
);

// Reseller deletes one of their own listings (refused while a request on it is open)
PairsRouter.delete(
  "/delete-pairs/:id",
  auth(["Reseller"]),
  validateRequest(PairsValidations.deletePairValidationSchema),
  PairsController.deletePairController,
);

//get my listed pair
PairsRouter.get(
  "/get-listed-pairs",
  auth(["Reseller"]),
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.getAllListedPairsController,
);

PairsRouter.get(
  "/browse-b2b-pairs",
  PairsController.browseB2BPairsController,
);

// Get single pair details
PairsRouter.get(
  "/get-single-pair/:id",
  // authorizeUser,
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.getSinglePairDetailsController,
);

//retailer

PairsRouter.post(
  "/request-new-product",
  authorizeUser,
  uploadPairImage.array("images", 8),
  PairsController.createProductRequestController,
);

PairsRouter.get(
  "/get-product-requests",
  authorizeUser,
  PairsController.getProductRequestsController,
);

PairsRouter.post(
  "/get-retailer-pair-request",
  authorizeUser,
  // validateRequest(PairsValidations.makeRequestForPairValidationSchema),
  PairsController.getAllRetailerPairRequestController,
);

PairsRouter.post(
  "/retailer-propose-counter-offer",
  authorizeUser,
  validateRequest(PairsValidations.proposeCounterOfferValidationSchema),
  PairsController.retailerProposeCounterOfferToPairRequestController,
);

//reseller
//get all pair request

// Previously also registered at "/get-product-requests", which shadowed it (Express matched the
// earlier product-request route first), so this handler was unreachable.
PairsRouter.get(
  "/get-pair-requests",
  authorizeUser,
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.getAllpairRequestController,
);

PairsRouter.get(
  "/get-single-product-request/:id",
  authorizeUser,
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.getSinglePairRequestDetails,
);

PairsRouter.post(
  "/accept-product-request/:id",
  auth(["Reseller", ]),
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.acceptPairRequestController,
);

// Retailer accepts a countered pair request from the reseller
PairsRouter.post(
  "/retailer-accept-pair-request/:id",
  auth(["Retailer"]),
  PairsController.retailerAcceptPairRequestController,
);

PairsRouter.post(
  "/cancel-product-request/:id",
  auth(["Reseller", ]),
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.cancelPairRequestController,
);

PairsRouter.post(
  "/reject-pair-request/:id",
  auth(["Reseller", "Retailer"]),
  // validateRequest(PairsValidations.addNewPairsZodSchema),
  PairsController.rejectPairRequestController,
);

PairsRouter.post(
  "/reject-product-request/:id",
  auth(["Reseller", "Retailer"]),
  PairsController.rejectPairRequestController,
);

PairsRouter.post(
  "/propose-counter-offer",
  auth(["Reseller", "Retailer"]),
  validateRequest(PairsValidations.proposeCounterOfferValidationSchema),
  PairsController.proposeCounterOfferToPairRequestController,
);

PairsRouter.patch(
  "/update-product-request-status/:id",
  auth(["Reseller"]),
  validateRequest(PairsValidations.updateProductRequestStatusValidationSchema),
  PairsController.updateProductRequestStatusController,
);

export default PairsRouter;
