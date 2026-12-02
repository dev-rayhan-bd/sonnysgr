import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import parseFormData from "../../middleware/parseFormData";
import { uploadCategoryImage } from "../../middleware/multerMiddleware";
import CategoryValidations from "./Category.validation";
import CategoryController from "./Category.controller";

const CategoryRouter = express.Router();

const ADMIN_ROLES = ["Admin", "Super_Admin"];

// --- Public / app-facing ---

// The category chips. `?retailerId=` counts only that store's products.
CategoryRouter.get(
  "/active",
  authorizeUser,
  validateRequest(CategoryValidations.activeCategoryQueryValidation),
  CategoryController.getActiveCategories
);

// --- Admin dashboard CRUD ---

CategoryRouter.post(
  "/",
  auth(ADMIN_ROLES),
  uploadCategoryImage.single("image"),
  parseFormData(),
  validateRequest(CategoryValidations.createCategoryValidation),
  CategoryController.createCategory
);

CategoryRouter.get(
  "/",
  auth(ADMIN_ROLES),
  validateRequest(CategoryValidations.categoryListQueryValidation),
  CategoryController.getAllCategories
);

CategoryRouter.get(
  "/:id",
  auth(ADMIN_ROLES),
  validateRequest(CategoryValidations.categoryIdParamValidation),
  CategoryController.getCategoryById
);

CategoryRouter.patch(
  "/:id",
  auth(ADMIN_ROLES),
  uploadCategoryImage.single("image"),
  parseFormData(),
  validateRequest(CategoryValidations.updateCategoryValidation),
  CategoryController.updateCategory
);

CategoryRouter.delete(
  "/:id",
  auth(ADMIN_ROLES),
  validateRequest(CategoryValidations.categoryIdParamValidation),
  CategoryController.deleteCategory
);

export default CategoryRouter;
