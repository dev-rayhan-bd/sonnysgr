import { Types } from "mongoose";
import ApiError from "../../../../error/ApiError";
import BuyerModel from "../Buyer.model";
import { FollowModel } from "../../Engagement/Engagement.model";

const getAlertPreferencesService = async (buyerId: string) => {
  const buyer: any = await BuyerModel.findById(buyerId)
    .select("alertPreferences shoeSize selectedShoeSize")
    .lean();

  if (!buyer) {
    throw new ApiError(404, "Buyer not found");
  }

  // Get followed retailers and count active alerts on each
  const followedStores = await FollowModel.find({ buyerId: new Types.ObjectId(buyerId) })
    .populate({
      path: "retailerId",
      select: "name image",
    }) 
    .lean();

  const formattedStores = followedStores.map((follow: any) => {
    // If customized, use the customize object, otherwise count based on global preferences
    const preferences = follow.alertPreferences?.isCustomized
      ? follow.alertPreferences
      : (buyer.alertPreferences || { newArrivals: true, exclusiveDrops: true, flashSales: false, restocks: true });

    let activeAlertsCount = 0;
    if (preferences.newArrivals) activeAlertsCount++;
    if (preferences.exclusiveDrops) activeAlertsCount++;
    if (preferences.flashSales) activeAlertsCount++;
    if (preferences.restocks) activeAlertsCount++;

    return {
      retailerId: follow.retailerId?._id,
      name: follow.retailerId?.name || "Unknown Store",
      image: follow.retailerId?.image || "",
      activeAlertsCount,
      alertPreferences: follow.alertPreferences || {
        newArrivals: true,
        exclusiveDrops: true,
        flashSales: false,
        restocks: true,
        isCustomized: false,
      },
    };
  });

  return {
    alertPreferences: buyer.alertPreferences || {
      newArrivals: true,
      exclusiveDrops: true,
      flashSales: false,
      restocks: true,
      quietHours: { active: false, start: "10:00 PM", end: "08:00 AM" },
    },
    shoeSize: buyer.shoeSize,
    selectedShoeSize: buyer.selectedShoeSize,
    stores: formattedStores,
  };
};

const updateGlobalAlertsService = async (buyerId: string, payload: any) => {
  const buyer: any = await BuyerModel.findById(buyerId).select("alertPreferences").lean();
  if (!buyer) {
    throw new ApiError(404, "Buyer not found");
  }

  // Build $set with dot-notation so unmentioned sub-fields (like quietHours) are preserved
  const setFields: Record<string, any> = {};
  const { quietHours, ...flags } = payload;

  for (const [key, value] of Object.entries(flags)) {
    if (value !== undefined) setFields[`alertPreferences.${key}`] = value;
  }

  if (quietHours && typeof quietHours === "object") {
    for (const [k, v] of Object.entries(quietHours)) {
      if (v !== undefined) setFields[`alertPreferences.quietHours.${k}`] = v;
    }
  }

  const updated = await BuyerModel.findByIdAndUpdate(
    buyerId,
    { $set: setFields },
    { new: true }
  ).select("alertPreferences").lean();

  return (updated as any)?.alertPreferences;
};

const updateStoreAlertsService = async (buyerId: string, retailerId: string, payload: any) => {
  if (!Types.ObjectId.isValid(retailerId)) {
    throw new ApiError(400, "Invalid retailer ID format");
  }

  const follow = await FollowModel.findOne({
    buyerId: new Types.ObjectId(buyerId),
    retailerId: new Types.ObjectId(retailerId),
  });

  if (!follow) {
    throw new ApiError(400, "You must follow this retailer before customizing their alert preferences.");
  }

  // Merge payload onto follow alertPreferences
  follow.alertPreferences = {
    newArrivals: follow.alertPreferences?.newArrivals ?? true,
    exclusiveDrops: follow.alertPreferences?.exclusiveDrops ?? true,
    flashSales: follow.alertPreferences?.flashSales ?? false,
    restocks: follow.alertPreferences?.restocks ?? true,
    isCustomized: follow.alertPreferences?.isCustomized ?? false,
    ...payload,
  };

  await follow.save();
  return follow.alertPreferences;
};

export const AlertSettingsServices = {
  getAlertPreferencesService,
  updateGlobalAlertsService,
  updateStoreAlertsService,
};
export default AlertSettingsServices;
