import { AuthRequest } from "../../../interface/authRequest";
import catchAsync from "../../../utilities/catchasync";
import sendResponse from "../../../utilities/sendResponse";
import PromotionServices from "./Promotion.service";

const createNewPromotionController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.createNewPromotionService(
    user,
    req.files as Express.Multer.File[] | undefined,
    req.body
  );

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "Promotion created successfully",
    data: result,
  });
});

const editPromotion = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.editPromotionService(
    user,
    req.files as Express.Multer.File[] | undefined,
    req.params.id,
    req.body
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Promotion updated successfully.",
    data: result,
  });
});

const getAllPreviousPromotion = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.getAllRetailerPromotion(user, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Retrieved all promotion.",
    data: { stats: result.stats, promotions: result.data },
    meta: result.meta,
  });
});

/** Send a saved draft, immediately or at a chosen time. */
const publishPromotionController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.publishPromotionService(user, req.params.id, req.body);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Promotion published successfully.",
    data: result,
  });
});

const getBuyerPromotion = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.getAllBuyerPromotion(user, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Retrieved buyer promotions successfully.",
    data: result,
  });
});

const getAudiencePreview = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.getAudiencePreview(user, req.query);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Audience reach preview calculated successfully.",
    data: result,
  });
});

const endPromotionController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.endPromotionService(user, req.params.id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Campaign ended successfully.",
    data: result,
  });
});

const deletePromotionController = catchAsync(async (req, res) => {
  const { user } = req as AuthRequest;
  const result = await PromotionServices.deletePromotionService(user, String(req.params.id));

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Draft promotion deleted successfully.",
    data: result,
  });
});

const PromotionController = {
  deletePromotionController,
  createNewPromotionController,
  editPromotion,
  getAllPreviousPromotion,
  publishPromotionController,
  getBuyerPromotion,
  getAudiencePreview,
  endPromotionController,
};

export default PromotionController;
