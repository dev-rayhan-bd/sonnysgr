import mongoose from 'mongoose';
import PromotionModel from '../Promotion.model';
import { IPromotion } from '../Promotion.interface';
import RetailerModel from '../../Retailer/Retailer.model';
import BuyerModel from '../../Buyer/Buyer.model';
import { FollowModel } from '../../Engagement/Engagement.model';
import { NotificationModel } from '../../Notification/Notification.model';
import { sendPushToUsers } from '../../../../helper/push';
import { getIO } from '../../../../socket/socket.connection';
import {
  ENUM_NOTIFICATION_TYPE,
  ENUM_PROMOTION_RECEIVER_TYPE,
  ENUM_PROMOTION_TYPE,
} from '../../../../utilities/enum';
import { DEFAULT_STORE_SETTINGS } from '../../Retailer/Retailer.constant';

/** Miles per radian, for $centerSphere. */
const EARTH_RADIUS_MILES = 3963.2;

/** Each promotion type maps onto the notification type the app already knows how to render. */
const NOTIFICATION_TYPE_BY_PROMOTION: Record<string, string> = {
  [ENUM_PROMOTION_TYPE.FLASH_SALE]: ENUM_NOTIFICATION_TYPE.PROMOTION_FLASH_SALE,
  [ENUM_PROMOTION_TYPE.NEW_ARRIVALS]: ENUM_NOTIFICATION_TYPE.PROMOTION_NEW_ARRIVAL,
  [ENUM_PROMOTION_TYPE.RESTOCK_ALERT]: ENUM_NOTIFICATION_TYPE.RESTOCK_ALERT,
  [ENUM_PROMOTION_TYPE.EXCLUSIVE_DROP]: ENUM_NOTIFICATION_TYPE.PROMOTION_EXCLUSIVE_DROP,
  [ENUM_PROMOTION_TYPE.GENERAL_ANNOUNCEMENT]: ENUM_NOTIFICATION_TYPE.PROMOTION_ANNOUNCEMENT,
};

/**
 * Sub-Service that actually delivers a promotion (REQUIREMENTS 17.4).
 *
 * Creating a promotion used to change a database row and nothing else: no notification was
 * written and no push was sent, so a buyer only learned about a flash sale if they happened
 * to open the promotions tab. This resolves the audience, writes one notification per buyer
 * and pushes to their devices.
 */
export class PromotionDispatchSubService {
  /**
   * Resolve the buyers a promotion is aimed at.
   *
   * The three audiences mirror the picker in the app, and the radius comes from the store's
   * own service radius so that the number shown in the audience preview and the number
   * actually reached are the same figure.
   */
  static async resolveSegments(
    retailerId: mongoose.Types.ObjectId | string,
    options: { sizes?: number[]; radiusMiles?: number } = {}
  ): Promise<{
    followers: mongoose.Types.ObjectId[];
    nearby: mongoose.Types.ObjectId[];
    sizeMatch: mongoose.Types.ObjectId[];
    radiusMiles: number;
  }> {
    const storeId = new mongoose.Types.ObjectId(String(retailerId));

    const retailer = (await RetailerModel.findById(storeId)
      .select('location storeSettings')
      .lean()) as any;

    const radiusMiles =
      options.radiusMiles ||
      retailer?.storeSettings?.serviceRadiusMiles ||
      DEFAULT_STORE_SETTINGS.serviceRadiusMiles;

    const follows = await FollowModel.find({ retailerId: storeId })
      .select('buyerId')
      .lean<{ buyerId: mongoose.Types.ObjectId }[]>();
    const followers = follows.map((f) => f.buyerId);

    const [lng, lat] = retailer?.location?.coordinates || [0, 0];
    if (!lng && !lat) {
      return { followers, nearby: [], sizeMatch: [], radiusMiles };
    }

    const within = {
      location: {
        $geoWithin: { $centerSphere: [[lng, lat], radiusMiles / EARTH_RADIUS_MILES] },
      },
    };

    const nearbyBuyers = await BuyerModel.find(within)
      .select('_id')
      .lean<{ _id: mongoose.Types.ObjectId }[]>();
    const nearby = nearbyBuyers.map((b) => b._id);

    let sizeMatch: mongoose.Types.ObjectId[] = [];
    const sizes = options.sizes || [];
    if (sizes.length) {
      const matched = await BuyerModel.find({
        ...within,
        $or: [{ shoeSize: { $in: sizes } }, { 'selectedShoeSize.size': { $in: sizes } }],
      })
        .select('_id')
        .lean<{ _id: mongoose.Types.ObjectId }[]>();
      sizeMatch = matched.map((b) => b._id);
    }

    return { followers, nearby, sizeMatch, radiusMiles };
  }

  /** The audience names the promotion selected, tolerating the older single-value field. */
  static selectedSegments(promotion: Partial<IPromotion>): string[] {
    const many = (promotion as any).recipients;
    if (Array.isArray(many) && many.length) return many;
    return promotion.recepient ? [promotion.recepient] : [];
  }

  /**
   * Every buyer a promotion should reach, deduplicated.
   *
   * The app lets a store tick all three audiences at once and promises "overlapping audiences
   * count once", so this unions the selected segments through a Set rather than summing them.
   */
  static async resolveAudience(promotion: IPromotion): Promise<mongoose.Types.ObjectId[]> {
    const retailerId = new mongoose.Types.ObjectId(String(promotion.retailerID));
    const selected = this.selectedSegments(promotion);
    if (!selected.length) return [];

    const needsSizes = selected.includes(ENUM_PROMOTION_RECEIVER_TYPE.MY_SIZE_AUDIENCE);
    const sizes = needsSizes ? await this.sizesForPromotion(promotion, retailerId) : [];

    const segments = await this.resolveSegments(retailerId, { sizes });

    const unique = new Map<string, mongoose.Types.ObjectId>();
    const add = (ids: mongoose.Types.ObjectId[]) => {
      for (const id of ids) unique.set(String(id), id);
    };

    if (selected.includes(ENUM_PROMOTION_RECEIVER_TYPE.ALL_MY_FOLLOWERS)) add(segments.followers);
    if (selected.includes(ENUM_PROMOTION_RECEIVER_TYPE.NEARBY_CUSTOMERS)) add(segments.nearby);
    if (needsSizes) add(segments.sizeMatch);

    return [...unique.values()];
  }

  /**
   * Which sizes a size-targeted promotion is about: the ones the retailer named, else every
   * size currently in stock on the products the targeting keywords match.
   */
  private static async sizesForPromotion(
    promotion: IPromotion,
    retailerId: mongoose.Types.ObjectId
  ): Promise<number[]> {
    const explicit = promotion.targetSizes;
    if (Array.isArray(explicit) && explicit.length) {
      return explicit.map(Number).filter((n: number) => Number.isFinite(n) && n > 0);
    }

    const { ProductModel } = await import('../../Product/Product.model');
    const filter: Record<string, unknown> = { retailerId };

    const keywords = promotion.targeting?.keywords || [];
    if (keywords.length) {
      const escapeRegex = (await import('../../../../utilities/escapeRegex')).default;
      filter.$or = keywords.flatMap((word) => [
        { name: { $regex: escapeRegex(word), $options: 'i' } },
        { brand: { $regex: escapeRegex(word), $options: 'i' } },
      ]);
    }

    const products = await ProductModel.find(filter).select('variant').lean<any[]>();
    const sizes = new Set<number>();
    for (const product of products) {
      for (const variant of product.variant || []) {
        const size = Number(variant.size);
        if (Number.isFinite(size) && size > 0 && (variant.stock || 0) > 0) sizes.add(size);
      }
    }
    return [...sizes];
  }

  /**
   * The push copy. The wizard has its own notification composer, so prefer what the store
   * wrote there and fall back to the promotion's title and message.
   */
  private static buildCopy(promotion: IPromotion, storeName: string) {
    const title =
      promotion.pushTitle?.trim() || promotion.title?.trim() || `${storeName}: ${promotion.type}`;

    const offer = promotion.discount?.label?.trim();
    const base =
      promotion.pushBody?.trim() ||
      promotion.content?.trim() ||
      `${storeName} has something new for you.`;

    return { title, body: offer ? `${offer} — ${base}` : base };
  }

  /**
   * Deliver the promotion and record how many buyers it reached.
   *
   * Safe to call more than once: `dispatchedAt` is claimed with a conditional update, so the
   * cron activating a scheduled promotion cannot double-send one already sent.
   */
  static async dispatch(promotionId: mongoose.Types.ObjectId | string) {
    const claimed = await PromotionModel.findOneAndUpdate(
      { _id: promotionId, dispatchedAt: null },
      { $set: { dispatchedAt: new Date() } },
      { new: true }
    ).lean<IPromotion & { _id: mongoose.Types.ObjectId }>();

    if (!claimed) return { dispatched: false, reach: 0 };

    try {
      const retailer = (await RetailerModel.findById(claimed.retailerID)
        .select('name image')
        .lean()) as any;
      const storeName = retailer?.name || 'A local store';

      const audience = await this.resolveAudience(claimed);
      if (!audience.length) {
        await PromotionModel.updateOne({ _id: claimed._id }, { $set: { reach: 0 } });
        return { dispatched: true, reach: 0 };
      }

      const { title, body } = this.buildCopy(claimed, storeName);
      const type =
        NOTIFICATION_TYPE_BY_PROMOTION[claimed.type] || ENUM_NOTIFICATION_TYPE.PROMOTION_ANNOUNCEMENT;

      // insertMany, not one create per buyer: an audience is hundreds of rows, and
      // NotificationHelper would also fire a separate push for each of them.
      await NotificationModel.insertMany(
        audience.map((buyerId) => ({
          toId: buyerId,
          toModel: 'Buyer',
          title,
          description: body,
          type,
          referenceId: claimed._id,
          referenceModel: 'Promotion',
          metaData: {
            promotionType: claimed.type,
            storeName,
            discountLabel: claimed.discount?.label || '',
            expiresAt: claimed.expiresAt,
          },
        })),
        { ordered: false }
      );

      // One multicast for the whole audience instead of one call per buyer
      const push = await sendPushToUsers(audience, {
        title,
        body,
        data: {
          type,
          promotionId: String(claimed._id),
          retailerId: String(claimed.retailerID),
          referenceModel: 'Promotion',
        },
      });

      this.emitBadges(audience);

      await PromotionModel.updateOne({ _id: claimed._id }, { $set: { reach: audience.length } });

      console.log(
        `[PROMOTION] "${title}" reached ${audience.length} buyers (push: ${push.sent}/${push.devices} devices).`
      );
      return { dispatched: true, reach: audience.length, push };
    } catch (error) {
      // Let a retry happen: the promotion is live, it just has not been announced yet
      await PromotionModel.updateOne({ _id: claimed._id }, { $set: { dispatchedAt: null } });
      console.error('[PROMOTION] dispatch failed:', (error as Error).message);
      return { dispatched: false, reach: 0 };
    }
  }

  /** Nudge the unread badge for buyers who have the app open. */
  private static emitBadges(audience: mongoose.Types.ObjectId[]) {
    try {
      const io = getIO();
      for (const buyerId of audience) {
        io.to(String(buyerId)).emit('promotion_received', { at: new Date() });
      }
    } catch {
      // Socket is optional; the stored notification and the push already went out
    }
  }
}

export default PromotionDispatchSubService;
