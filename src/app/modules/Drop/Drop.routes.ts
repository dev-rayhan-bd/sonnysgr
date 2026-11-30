import express from "express";
import { auth } from "../../middleware/auth";
import { ENUM_USER_Type } from "../../../utilities/enum";
import { uploadProductImage } from "../../middleware/multerMiddleware";
import DropController from "./Drop.controller";
import DropValidations from "./Drop.validation";
import validateRequest from "../../middleware/validateRequest";

const DropRouter = express.Router();

DropRouter.post(
  "/create-drop",
  auth([ENUM_USER_Type.RETAILER]),
  uploadProductImage.array("drop-image", 8),
  DropController.createDropController
);

DropRouter.patch(
  "/edit-drop/:id",
  auth([ENUM_USER_Type.RETAILER]),
  uploadProductImage.array("drop-image", 8),
  DropController.editDropController
);

DropRouter.delete(
  "/delete-drop/:id",
  auth([ENUM_USER_Type.RETAILER]),
  DropController.deleteDropController
);

DropRouter.get(
  "/get-drop",
  auth([ENUM_USER_Type.RETAILER]),
  DropController.getDropController
);

// Buyer: upcoming drops feed with reminder state
DropRouter.get(
  "/upcoming",
  auth([ENUM_USER_Type.BUYER]),
  DropController.getUpcomingDropsController
);

// Buyer: set / remove a reminder for a drop
DropRouter.post(
  "/:id/reminder",
  auth([ENUM_USER_Type.BUYER]),
  validateRequest(DropValidations.setDropReminderValidation),
  DropController.addDropReminderController
);

DropRouter.delete(
  "/:id/reminder",
  auth([ENUM_USER_Type.BUYER]),
  validateRequest(DropValidations.removeDropReminderValidation),
  DropController.removeDropReminderController
);

export default DropRouter;
