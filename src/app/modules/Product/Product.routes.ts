import express from "express";
import { auth, authorizeUser } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import ProductValidations from "./Product.validation";
import ProductController from "./Product.controller";
import parseFormData from "../../middleware/parseFormData";
import { check } from "zod/v4/mini";
import { uploadProductImage } from "../../middleware/multerMiddleware";


const ProductRouter = express.Router();

ProductRouter.post(
    "/add-new-product",
    authorizeUser,
    uploadProductImage.array("product-image", 8),
    // Accepts the whole body in one `data` JSON field next to the files, or flat fields
    parseFormData(),
    ProductController.addProductController
);

ProductRouter.patch(
    "/edit-product/:id",
    authorizeUser,
    uploadProductImage.array("product-image", 8),
    parseFormData(),
    ProductController.editProductController
);

ProductRouter.delete(
    "/delete-product/:id",
    authorizeUser,
    // uploadProductImage.array("product-image",8),
    // validateRequest(ProductValidations.addNewProductValidation),
    ProductController.deleteProductController
);

ProductRouter.get(
    "/search-product",
    authorizeUser,
    // validateRequest(ProductValidations.searchProductsZodSchema, "query"),
    ProductController.searchProductsController
);

ProductRouter.get(
    "/trending-and-recent-searches",
    authorizeUser,
    ProductController.getTrendingNowAndRecentSearchesController
);

ProductRouter.get(
    "/get-all-products",
    authorizeUser,
    ProductController.getAllProductsController
);

ProductRouter.get(
    "/get-product-detail/:id",
    auth([], false),
    ProductController.getProductDetailByIdController
);

// --- Barcode scanner (retailer in-store tool) ---
ProductRouter.get(
    "/lookup-barcode/:barcode",
    auth(["Retailer"]),
    validateRequest(ProductValidations.lookupBarcodeValidation),
    ProductController.lookupBarcodeController
);

ProductRouter.post(
    "/scan-restock",
    auth(["Retailer"]),
    validateRequest(ProductValidations.scanRestockValidation),
    ProductController.scanRestockController
);

ProductRouter.patch(
    "/assign-barcode",
    auth(["Retailer"]),
    validateRequest(ProductValidations.assignBarcodeValidation),
    ProductController.assignBarcodeController
);

ProductRouter.delete(
    "/delete-recent-search/:id",
    authorizeUser,
    ProductController.deleteRecentSearchController
);

// Buyer: recently viewed products (auto-recorded on product detail fetch)
ProductRouter.get(
    "/recently-viewed",
    auth(["Buyer"]),
    ProductController.getRecentlyViewedController
);

ProductRouter.delete(
    "/recently-viewed",
    auth(["Buyer"]),
    ProductController.clearRecentlyViewedController
);

ProductRouter.delete(
    "/recently-viewed/:productId",
    auth(["Buyer"]),
    validateRequest(ProductValidations.removeRecentlyViewedValidation),
    ProductController.removeRecentlyViewedController
);

// All users: new arrivals feed (products added in last N days)
ProductRouter.get(
    "/new-arrivals",
    authorizeUser,
    ProductController.getNewArrivalsController
);

export default ProductRouter;




