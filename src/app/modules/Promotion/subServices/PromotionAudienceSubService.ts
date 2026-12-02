import mongoose from 'mongoose';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import { FollowModel } from '../../Engagement/Engagement.model';
import RetailerModel from '../../Retailer/Retailer.model';
import { DEFAULT_STORE_SETTINGS } from '../../Retailer/Retailer.constant';
import BuyerModel from '../../Buyer/Buyer.model';
import AppError from '../../../errors/AppError';
import { StatusCodes } from 'http-status-codes';
import { PromotionDispatchSubService } from './PromotionDispatchSubService';

/**
 * Sub-Service dedicated to Promotion Audience Calculation & Reach Estimation
 * Backs the mobile UI screen: "Review your promotion"
 */
export class PromotionAudienceSubService {
  /**
   * Calculate live audience reach estimate for the retailer's promotion
   * @param userDetails Retailer's JWT payload
   * @param query radius (in miles), shoeSize, recipientType
   */
  static async getAudiencePreview(
    userDetails: IJwtPayload,
    query: Record<string, unknown>
  ) {
    const { profileId } = userDetails;
    const retailerObjectId = new mongoose.Types.ObjectId(profileId);

    const retailer = (await RetailerModel.findById(retailerObjectId).lean()) as any;
    if (!retailer) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Retailer profile not found.');
    }

    // Explicit radius wins; otherwise the store's configured service radius
    const radiusMiles = Number(
      query.radiusMiles ||
        query.radius ||
        retailer.storeSettings?.serviceRadiusMiles ||
        DEFAULT_STORE_SETTINGS.serviceRadiusMiles
    );
    if (!Number.isFinite(radiusMiles) || radiusMiles <= 0) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'radius must be a positive number of miles.');
    }
    // $centerSphere takes radians: distance / Earth radius (3963.2 miles)
    const radiusRadians = radiusMiles / 3963.2;
    const targetSize = query.shoeSize ? Number(query.shoeSize) : null;

    // The sizes the size-match segment is about: whatever the retailer typed on step 1
    const sizes = this.parseSizes(query.targetSizes ?? query.shoeSize);

    // Same resolver the dispatch uses, so this preview cannot promise a different audience
    // than the one that actually receives the promotion.
    const segments = await PromotionDispatchSubService.resolveSegments(retailerObjectId, {
      sizes,
      radiusMiles,
    });

    // "Overlapping audiences count once": a real union, not followers + 85% of nearby
    const unique = new Set<string>();
    for (const id of [...segments.followers, ...segments.nearby, ...segments.sizeMatch]) {
      unique.add(String(id));
    }

    return {
      storeName: retailer.name,
      radiusMiles,
      targetShoeSize: targetSize,
      targetSizes: sizes,
      audienceBreakdown: {
        followersCount: segments.followers.length,
        nearbyCustomersCount: segments.nearby.length,
        sizeMatchCount: segments.sizeMatch.length,
        /** Deduplicated union of all three segments (REQUIREMENTS 17.3). */
        estimatedTotalReach: unique.size,
      },
    };
  }

  /** Sizes arrive as "9,10" from the query string or as a single number. */
  private static parseSizes(raw: unknown): number[] {
    if (raw === undefined || raw === null || raw === '') return [];
    const parts = Array.isArray(raw) ? raw : String(raw).split(',');
    return [
      ...new Set(
        parts
          .map((p) => Number(String(p).trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      ),
    ];
  }
}
