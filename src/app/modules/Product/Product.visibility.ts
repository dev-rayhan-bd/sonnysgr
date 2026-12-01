import mongoose from 'mongoose';
import RetailerModel from '../Retailer/Retailer.model';
import { ENUM_PRODUCT_AVAILABILITY } from '../../../utilities/enum';

/**
 * Buyer-facing visibility gate for products.
 *
 * Two rules decide whether a buyer may see a listing at all:
 *   1. the owning store is approved — admin review (Module 19.2) has to mean something,
 *      so a Pending or Rejected store must not be able to sell;
 *   2. the listing is not paused by the store.
 *
 * Sold Out and Coming Soon stay visible on purpose: buyers need to find them to set
 * restock alerts and wishlist upcoming pairs. The curated feeds (New Arrivals,
 * Trending) narrow further on their own.
 */

/** Paused by the store — hidden from every buyer-facing list. */
export const BUYER_HIDDEN_AVAILABILITY = [ENUM_PRODUCT_AVAILABILITY.ON_HOLD];

/**
 * Products carry no approval flag of their own, so resolve the approved store ids and
 * match on those. Store counts are per-city in this marketplace, which keeps the id
 * list small; if that stops holding, move these call sites to a `$lookup` + `$match`.
 */
export const approvedStoreIds = async (): Promise<mongoose.Types.ObjectId[]> => {
  const stores = await RetailerModel.find({ isApproved: true })
    .select('_id')
    .lean<{ _id: mongoose.Types.ObjectId }[]>();

  return stores.map((s) => s._id);
};

export const approvedStoreMatch = async (): Promise<Record<string, unknown>> => ({
  retailerId: { $in: await approvedStoreIds() },
});

/**
 * Narrow an existing store-id list down to the approved ones. Callers that already
 * scope by store (followed stores, a single store page) must intersect rather than
 * spread `approvedStoreMatch`, which would overwrite their own `retailerId` clause.
 */
export const keepApprovedStores = async (
  storeIds: (mongoose.Types.ObjectId | string)[]
): Promise<mongoose.Types.ObjectId[]> => {
  const approved = new Set((await approvedStoreIds()).map(String));
  return storeIds
    .filter((id) => approved.has(String(id)))
    .map((id) => (typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id));
};

/** Approved store + not paused. The default gate for catalog, search and detail. */
export const buyerVisibleProductMatch = async (): Promise<Record<string, unknown>> => ({
  ...(await approvedStoreMatch()),
  availability: { $nin: BUYER_HIDDEN_AVAILABILITY },
});
