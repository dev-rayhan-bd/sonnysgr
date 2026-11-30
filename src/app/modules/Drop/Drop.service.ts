import mongoose from "mongoose";
import ApiError from "../../../error/ApiError";
import { uploadFilesToCloudUrls } from "../../../helper/cloudStorage";
import { IJwtPayload } from "../../../interface/jwt.interface";
import AuthModel from "../auth/auth.model";
import DropModel from "./Drop.model";
import { DropReminderSubService } from "./subServices/DropReminderSubService";
import { IDrop } from "./Drop.interface";

const createDropService = async (
  userDetails: IJwtPayload,
  files: Express.Multer.File[],
  payload: any
) => {
  const auth = await AuthModel.findById(userDetails.authId);
  if (!auth || auth.status !== "Active") {
    throw new ApiError(403, "user.status == suspanded user can not perform add product");
  }

  // Only replace Pending/Rejected drops — never wipe an Approved or live drop
  const activeDrop = await DropModel.findOne({
    retailerId: userDetails.profileId,
    approvalStatus: "Approved",
  });
  if (activeDrop) {
    throw new ApiError(409, "You already have an approved drop. Edit or close it before creating a new one.");
  }
  await DropModel.deleteMany({ retailerId: userDetails.profileId, approvalStatus: { $in: ["Pending", "Rejected"] } });

  const imageUrls = await uploadFilesToCloudUrls(files, "drops");

  // Parse types from form-data payload
  const vipEalryAccess = payload.vipEalryAccess === "true" || payload.vipEalryAccess === true;
  const raffledrop = payload.raffledrop === "true" || payload.raffledrop === true;
  const earlyMinustes = Number(payload.earlyMinustes) || 0;
  const maximumEntries = Number(payload.maximumEntries) || 0;

  const availablePairs = Number(payload.availablePairs) || 0;
  const estimatedDemand = payload.estimatedDemand || "";
  const staus = payload.staus || "upcomming";

  // Moderation state is admin-controlled; a new drop always starts as Pending
  delete payload.approvalStatus;
  delete payload.rejectionReason;

  const dropData = {
    ...payload,
    retailerId: userDetails.profileId,
    dropImages: imageUrls,
    vipEalryAccess,
    raffledrop,
    earlyMinustes,
    maximumEntries,
    stockAvailablity: {
      availablePairs,
      estimatedDemand,
      staus,
    },
  };

  const result = await DropModel.create(dropData);
  if (!result) {
    throw new ApiError(500, "Failed to create Drop");
  }

  return result;
};

const editDropService = async (
  userDetails: IJwtPayload,
  id: string,
  files: Express.Multer.File[],
  payload: any
) => {
  const auth = await AuthModel.findById(userDetails.authId);
  if (!auth || auth.status !== "Active") {
    throw new ApiError(403, "user.status == suspanded user can not perform add product");
  }

  const drop = await DropModel.findOne({ _id: id, retailerId: userDetails.profileId });
  if (!drop) {
    throw new ApiError(404, "Drop not found");
  }

  // Ownership and moderation state are not editable via payload
  delete payload.retailerId;
  delete payload.approvalStatus;
  delete payload.rejectionReason;

  if (files && files.length > 0) {
    const imageUrls = await uploadFilesToCloudUrls(files, "drops");
    payload.dropImages = imageUrls;
  }

  // Parse types from form-data payload if provided
  if (payload.vipEalryAccess !== undefined) {
    payload.vipEalryAccess = payload.vipEalryAccess === "true" || payload.vipEalryAccess === true;
  }
  if (payload.raffledrop !== undefined) {
    payload.raffledrop = payload.raffledrop === "true" || payload.raffledrop === true;
  }
  if (payload.earlyMinustes !== undefined) {
    payload.earlyMinustes = Number(payload.earlyMinustes) || 0;
  }
  if (payload.maximumEntries !== undefined) {
    payload.maximumEntries = Number(payload.maximumEntries) || 0;
  }

  // Handle stockAvailablity nested update if flat fields are provided
  if (payload.availablePairs !== undefined || payload.estimatedDemand !== undefined || payload.staus !== undefined) {
    const currentStock = drop.stockAvailablity || { availablePairs: 0, estimatedDemand: "", staus: "upcomming" };
    const availablePairs = payload.availablePairs !== undefined ? Number(payload.availablePairs) : currentStock.availablePairs;
    const estimatedDemand = payload.estimatedDemand !== undefined ? payload.estimatedDemand : currentStock.estimatedDemand;
    const staus = payload.staus !== undefined ? payload.staus : currentStock.staus;

    payload.stockAvailablity = {
      availablePairs,
      estimatedDemand,
      staus,
    };
  }

  // If the drop was already approved and content fields changed, reset for re-review
  const contentFields = ["dropName", "dropImages", "realeaseDate", "description", "brand", "model", "colorway"];
  const hasContentChange = contentFields.some((f) => payload[f] !== undefined);
  if (hasContentChange && drop.approvalStatus === "Approved") {
    payload.approvalStatus = "Pending";
  }

  Object.assign(drop, payload);
  await drop.save();

  return drop;
};

const deleteDropService = async (userDetails: IJwtPayload, id: string) => {
  const auth = await AuthModel.findById(userDetails.authId);
  if (!auth || auth.status !== "Active") {
    throw new ApiError(403, "user.status == suspanded user can not perform add product");
  }

  const result = await DropModel.findOneAndDelete({ _id: id, retailerId: userDetails.profileId });
  if (!result) {
    throw new ApiError(404, "Drop not found");
  }

  return null;
};

const getDropService = async (userDetails: IJwtPayload) => {
  const auth = await AuthModel.findById(userDetails.authId);
  if (!auth || auth.status !== "Active") {
    throw new ApiError(403, "user.status == suspanded user can not perform add product");
  }

  const drop = await DropModel.findOne({ retailerId: userDetails.profileId });
  return drop;
};

// --- Buyer-facing drop endpoints ---

const getUpcomingDropsService = async (buyerId: string, query: Record<string, any>) => {
  const limit = Number(query.limit) || 20;
  const page = Number(query.page) || 1;
  const skip = (page - 1) * limit;

  const buyerObjId = new mongoose.Types.ObjectId(buyerId);

  // Only show drops whose release date is in the future or within the last 24h (live window)
  const liveWindowMs = 24 * 60 * 60 * 1000;
  const cutoff = new Date(Date.now() - liveWindowMs);

  const pipeline: mongoose.PipelineStage[] = [
    {
      $match: {
        approvalStatus: "Approved",
        "stockAvailablity.staus": { $in: ["upcomming", "live"] },
        realeaseDate: { $gte: cutoff },
      },
    },
    { $sort: { realeaseDate: 1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: "dropreminders",
              let: { dropId: "$_id" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        { $eq: ["$dropId", "$$dropId"] },
                        { $eq: ["$buyerId", buyerObjId] },
                      ],
                    },
                  },
                },
              ],
              as: "reminderSet",
            },
          },
          {
            $lookup: {
              from: "retailers",
              localField: "retailerId",
              foreignField: "_id",
              pipeline: [{ $project: { name: 1, image: 1 } }],
              as: "retailer",
            },
          },
          { $unwind: { path: "$retailer", preserveNullAndEmptyArrays: true } },
          {
            $addFields: {
              reminderAt: { $ifNull: [{ $arrayElemAt: ["$reminderSet.remindAt", 0] }, null] },
              reminderSet: { $gt: [{ $size: "$reminderSet" }, 0] },
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await DropModel.aggregate(pipeline);
  const total = result?.total?.[0]?.count ?? 0;

  return { meta: { page, limit, total }, data: result?.data ?? [] };
};

const addDropReminderService = DropReminderSubService.setReminder.bind(DropReminderSubService);
const removeDropReminderService = DropReminderSubService.removeReminder.bind(DropReminderSubService);
const sendDueDropRemindersService = DropReminderSubService.sendDueReminders.bind(DropReminderSubService);

const DropServices = {
  createDropService,
  editDropService,
  deleteDropService,
  getDropService,
  getUpcomingDropsService,
  addDropReminderService,
  removeDropReminderService,
  sendDueDropRemindersService,
};

export default DropServices;
