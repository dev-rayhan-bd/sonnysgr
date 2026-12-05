import { AuthRequest } from "../../../interface/authRequest";
import catchAsync from "../../../utilities/catchasync";
import sendResponse from "../../../utilities/sendResponse";
import ProductServices from "./Product.service";

const addProductController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
//   console.log("product userDetails", user);
  const files = req.files as Express.Multer.File[];
  // console.log(req.body);
  const result = await ProductServices.addProductService(user, files, req.body);

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "Product added successfully",
    data: result,
  });
});

const editProductController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;

  const files = req.files as Express.Multer.File[];
  // console.log(req.body);
  const result = await ProductServices.editProductService(
    user,
    req.params.id,
    files,
    req.body,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Product updated.",
    data: result,
  });
});

const deleteProductController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;

  // console.log(req.body);
  const result = await ProductServices.deleteProductService(
    user,
    req.params.id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Product deleted.",
    data: result,
  });
});

const searchProductsController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;

  const result = await ProductServices.searchProductsService(user, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Products searched successfully",
    data: result,
  });
});

const getTrendingNowAndRecentSearchesController = catchAsync(
  async (req, res) => {
    const { user } = req as AuthRequest;

    const result =
      await ProductServices.getTrendingNowAndRecentSearchesSevice(user);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Trending products and recent searches retrieved successfully",
      data: result,
    });
  },
);

const getProductDetailByIdController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const buyerId = user?.role === "Buyer" ? user.profileId : undefined;
  const retailerId = user?.role === "Retailer" ? user.profileId : undefined;
  const result = await ProductServices.getProductDetailsByIdService(
    req.params.id,
    buyerId,
    retailerId,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Product detail retrieved successfully",
    data: result,
  });
});

const deleteRecentSearchController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;

  const result = await ProductServices.deleteRecentSearchService(
    user,
    req.params.id,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Recent search deleted successfully",
    data: result,
  });
});

const getAllProductsController = catchAsync(async (req, res) => {
  const result = await ProductServices.getAllProductsService(req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Products retrieved successfully",
    data: result,
  });
});

// --- Barcode scanner (retailer) ---
const lookupBarcodeController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.lookupBarcodeService(user, String(req.params.barcode));

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: result.found ? "Barcode found in your inventory" : "Barcode not in your inventory yet",
    data: result,
  });
});

const scanRestockController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.scanRestockService(user, req.body);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: `Added ${result.addedQuantity} to size ${result.variant.size}. Stock is now ${result.variant.stock}.`,
    data: result,
  });
});

const assignBarcodeController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.assignBarcodeService(user, req.body);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Barcode linked to product size",
    data: result,
  });
});

const getRecentlyViewedController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.getRecentlyViewedService(user.profileId, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Recently viewed products retrieved.",
    data: result,
  });
});

const clearRecentlyViewedController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.clearRecentlyViewedService(user.profileId);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Recently viewed list cleared.",
    data: result,
  });
});

const removeRecentlyViewedController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await ProductServices.removeRecentlyViewedService(user.profileId, req.params.productId as string);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Product removed from recently viewed.",
    data: result,
  });
});

const getNewArrivalsController = catchAsync(async (req, res) => {
  const result = await ProductServices.getNewArrivalsService(req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "New arrivals retrieved.",
    meta: {
      page: result.meta.page,
      limit: result.meta.limit,
      total: result.meta.total,
      totalPage: Math.ceil(result.meta.total / result.meta.limit),
    },
    data: result.data,
  });
});

const ProductController = {
  addProductController,
  editProductController,
  deleteProductController,
  searchProductsController,
  getTrendingNowAndRecentSearchesController,
  getProductDetailByIdController,
  deleteRecentSearchController,
  getAllProductsController,
  lookupBarcodeController,
  scanRestockController,
  assignBarcodeController,
  getRecentlyViewedController,
  getNewArrivalsController,
  clearRecentlyViewedController,
  removeRecentlyViewedController,
};

export default ProductController;
