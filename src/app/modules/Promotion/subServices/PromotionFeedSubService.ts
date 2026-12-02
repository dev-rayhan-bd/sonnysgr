import mongoose from 'mongoose';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import PromotionModel from '../Promotion.model';
import RetailerModel from '../../Retailer/Retailer.model';
import BuyerModel from '../../Buyer/Buyer.model';
import QueryBuilder from '../../../builder/QueryBuilder';
import AppError from '../../../errors/AppError';
import { StatusCodes } from 'http-status-codes';
import { DEFAULT_STORE_SETTINGS, STORE_SETTINGS_LIMITS } from '../../Retailer/Retailer.constant';
import {
  ENUM_PROMOTION_RECEIVER_TYPE,
  ENUM_PROMOTION_STATUS,
} from '../../../../utilities/enum';

const METERS_PER_MILE = 1609.34;
/** The $geoNear prefilter: no store can configure a radius wider than this. */
const MAX_SERVICE_RADIUS_MILES = STORE_SETTINGS_LIMITS.serviceRadiusMiles.max;

/**
 * Sub-Service dedicated to Promotion Feeds (Retailer Admin View & Buyer Targeted Drops)
 */
export class PromotionFeedSubService {
  /**
   * Get all promotions created by this retailer with QueryBuilder
   */
  static async getAllRetailerPromotion(
    userDetails: IJwtPayload,
    query: Record<string, unknown>
  ) {
    const { profileId } = userDetails;

    const retailerObjectId = new mongoose.Types.ObjectId(profileId);
    const baseFilter: Record<string, any> = { retailerID: retailerObjectId };

    if (query.isActive !== undefined) {
      baseFilter.isActive = query.isActive === 'true' || query.isActive === true;
    }

    // The tab bar sends "All" for the unfiltered tab; treat it as no status filter
    const status = String(query.status ?? '').trim();
    if (status && status.toLowerCase() !== 'all') {
      baseFilter.status = status;
    }

    // `status` is a real schema field, so QueryBuilder.filter() would re-apply it from the
    // query string and undo the "All" handling above. Hide it from the builder.
    const { status: _tab, ...builderQuery } = query;

    const queryBuilder = new QueryBuilder(PromotionModel.find(baseFilter), builderQuery)
      .search(['title', 'content'])
      .filter()
      .sort()
      .paginate()
      .fields();

    const [data, meta, stats] = await Promise.all([
      queryBuilder.modelQuery,
      queryBuilder.countTotal(),
      this.getPromotionStats(retailerObjectId),
    ]);

    return { meta, stats, data };
  }

  /**
   * Header counters on the Promotions screen.
   *
   * Counted in one grouped pass over the store's promotions rather than one countDocuments
   * per tab, and every status is returned with an explicit 0 so the UI never shows a blank.
   */
  static async getPromotionStats(retailerId: mongoose.Types.ObjectId | string) {
    const grouped = await PromotionModel.aggregate<{ _id: string; count: number }>([
      { $match: { retailerID: new mongoose.Types.ObjectId(String(retailerId)) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const byStatus = Object.fromEntries(grouped.map((row) => [row._id, row.count]));
    const count = (key: string) => byStatus[key] || 0;

    return {
      total: grouped.reduce((sum, row) => sum + row.count, 0),
      active: count(ENUM_PROMOTION_STATUS.ACTIVE),
      scheduled: count(ENUM_PROMOTION_STATUS.SCHEDULED),
      draft: count(ENUM_PROMOTION_STATUS.DRAFT),
      ended: count(ENUM_PROMOTION_STATUS.ENDED),
      expired: count(ENUM_PROMOTION_STATUS.EXPIRED),
    };
  }

  /**
   * Get hyper-local promotions for Buyer feed using native MongoDB Aggregation
   * Prioritizes followed stores and stores within 20km radius
   */
  static async getAllBuyerPromotion(
    userDetails: IJwtPayload,
    query: Record<string, unknown>
  ) {
    const { profileId } = userDetails;
    const profileObjectId = new mongoose.Types.ObjectId(profileId);

    let lat = query.latitude ? Number(query.latitude) : null;
    let lng = query.longitude ? Number(query.longitude) : null;

    if (!lat || !lng) {
      const buyer = (await BuyerModel.findById(profileObjectId).lean()) as any;
      if (buyer?.location?.coordinates && buyer.location.coordinates[0] !== 0) {
        lng = buyer.location.coordinates[0];
        lat = buyer.location.coordinates[1];
      }
    }

    if (!lat || !lng) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        'Latitude and longitude are required to fetch local promotional flash sales.'
      );
    }

    // Approved stores only: the catalog hides an unapproved store's products, so its
    // promotions must not reach buyers either.
    const approvedStores = await RetailerModel.find({ isApproved: true })
      .select('_id')
      .lean<{ _id: mongoose.Types.ObjectId }[]>();
    const approvedStoreIds = approvedStores.map((s) => s._id);

    // Each store's own service radius decides who is "nearby", the same figure the audience
    // preview quotes to the retailer. A fixed 20km here meant the preview and the delivery
    // disagreed, so a store saw one reach number and a different set of buyers got it.
    const nearbyRetailers = await RetailerModel.aggregate([
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [lng, lat],
          },
          distanceField: 'distanceMeters',
          // Widest radius any store may configure; the per-store check below narrows it
          maxDistance: MAX_SERVICE_RADIUS_MILES * METERS_PER_MILE,
          spherical: true,
          query: { isApproved: true },
        },
      },
      {
        $project: {
          _id: 1,
          distanceMeters: 1,
          serviceRadiusMiles: {
            $ifNull: [
              '$storeSettings.serviceRadiusMiles',
              DEFAULT_STORE_SETTINGS.serviceRadiusMiles,
            ],
          },
        },
      },
      {
        $match: {
          $expr: {
            $lte: ['$distanceMeters', { $multiply: ['$serviceRadiusMiles', METERS_PER_MILE] }],
          },
        },
      },
      { $project: { _id: 1 } },
    ]);

    const nearbyRetailerIds = nearbyRetailers.map((r) => r._id);

    // "My Size Audience" reaches a nearby buyer whose saved sizes overlap the drop
    const buyer = (await BuyerModel.findById(profileObjectId)
      .select('shoeSize selectedShoeSize')
      .lean()) as any;
    const buyerSizes = [
      ...new Set(
        [
          Number(buyer?.shoeSize),
          ...(buyer?.selectedShoeSize || []).map((s: any) => Number(s?.size)),
        ].filter((n) => Number.isFinite(n) && n > 0)
      ),
    ];

    // Native aggregation for targeted drops
    const buyerFeed = await PromotionModel.aggregate([
      {
        $match: {
          status: ENUM_PROMOTION_STATUS.ACTIVE,
          isActive: true,
          retailerID: { $in: approvedStoreIds },
        },
      },
      {
        $lookup: {
          from: 'follows',
          let: { retailerId: '$retailerID' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$buyerId', profileObjectId] },
                    { $eq: ['$retailerId', '$$retailerId'] },
                  ],
                },
              },
            },
          ],
          as: 'follow',
        },
      },
      {
        $addFields: {
          isFollower: { $gt: [{ $size: '$follow' }, 0] },
          isNearby: { $in: ['$retailerID', nearbyRetailerIds] },
          // A store may tick several audiences; fall back to the original single field
          audiences: {
            $cond: [
              { $gt: [{ $size: { $ifNull: ['$recipients', []] } }, 0] },
              '$recipients',
              ['$recepient'],
            ],
          },
        },
      },
      {
        $match: {
          $or: [
            {
              $and: [
                { audiences: ENUM_PROMOTION_RECEIVER_TYPE.ALL_MY_FOLLOWERS },
                { isFollower: true },
              ],
            },
            {
              $and: [
                { audiences: ENUM_PROMOTION_RECEIVER_TYPE.NEARBY_CUSTOMERS },
                { isNearby: true },
              ],
            },
            // Previously missing: a size-targeted promotion matched no branch here, so the
            // option could be chosen in the app and then reached nobody at all.
            {
              $and: [
                { audiences: ENUM_PROMOTION_RECEIVER_TYPE.MY_SIZE_AUDIENCE },
                { isNearby: true },
                buyerSizes.length
                  ? {
                      $or: [
                        { targetSizes: { $in: buyerSizes } },
                        // No explicit sizes on the drop means it is for every nearby size
                        { targetSizes: { $in: [null, []] } },
                        { targetSizes: { $exists: false } },
                      ],
                    }
                  : { targetSizes: { $exists: false } },
              ],
            },
          ],
        },
      },
      {
        $lookup: {
          from: 'retailers',
          localField: 'retailerID',
          foreignField: '_id',
          as: 'retailer',
        },
      },
      { $unwind: { path: '$retailer', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          follow: 0,
          'retailer.tradeLicence': 0,
        },
      },
      { $sort: { createdAt: -1 } },
    ]);

    return buyerFeed;
  }
}
