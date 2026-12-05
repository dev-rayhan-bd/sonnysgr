import mongoose from 'mongoose';
import { StatusCodes } from 'http-status-codes';
import AppError from '../../../errors/AppError';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import { ProductModel, RecentSearchModel } from '../Product.model';
import { approvedStoreMatch, buyerVisibleProductMatch } from '../Product.visibility';
import escapeRegex from '../../../../utilities/escapeRegex';
import { attachOffers } from '../../Promotion/Promotion.offers';

/**
 * Sub-Service dedicated to Product Full-Text Searching, Trending & Search History
 */
export class ProductSearchSubService {
  /**
   * Search products by keyword (name, brand, style code, colorway, size)
   */
  static async searchProducts(
    userDetails: IJwtPayload,
    query: Record<string, unknown>
  ) {
    const rawSearch = ((query.searchtext || query.search || query.searchTerm) as string)?.trim();
    // Escaped once here because it feeds the four $regex fields below
    const search = rawSearch ? escapeRegex(rawSearch) : rawSearch;
    const type = query.type as string;

    const filter: Record<string, any> = { ...(await buyerVisibleProductMatch()) };

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { styleCode: { $regex: search, $options: 'i' } },
        { 'sneakerAttributes.colorway': { $regex: search, $options: 'i' } },
        { 'variant.size': rawSearch },
      ];

      // Save to recent searches asynchronously for buyers
      if (userDetails?.role === 'Buyer' && userDetails?.profileId) {
        RecentSearchModel.create({
          buyerId: userDetails.profileId,
          keyword: search,
          searchedAt: new Date(),
        }).catch(() => {});
      }
    }

    if (type) {
      filter.type = type;
    }

    const limit = Number(query.limit) || 20;
    const page = Number(query.page) || 1;
    const skip = (page - 1) * limit;

    const [rawProducts, total] = await Promise.all([
      ProductModel.find(filter)
        .select('name brand price images type categoryId retailerId availability variant styleCode sneakerAttributes')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ProductModel.countDocuments(filter),
    ]);

    const safeProducts = (rawProducts as any[]).map((p) => ({
      ...p,
      variant: Array.isArray(p.variant)
        ? p.variant.map(({ costPrice: _cp, ...v }: any) => v)
        : p.variant,
    }));

    // Search results carry the same offer badge the catalog and store pages show
    const products = await attachOffers(safeProducts);

    return {
      products,
      meta: {
        page,
        limit,
        total,
        totalPage: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get trending popular searches and buyer's recent search terms
   */
  static async getTrendingNowAndRecentSearches(userDetails: IJwtPayload) {
    const { profileId, role } = userDetails;

    // Buyer's 5 latest searches, with _id so the app can delete one (DELETE recent-search/:id)
    let recentSearches: { _id: unknown; keyword: string; searchedAt?: Date }[] = [];
    if (role === 'Buyer' && profileId) {
      const recent = await RecentSearchModel.find({ buyerId: profileId })
        .sort({ searchedAt: -1 })
        .limit(5)
        .select('_id keyword searchedAt')
        .lean();
      recentSearches = recent.map((r) => ({ _id: r._id, keyword: r.keyword, searchedAt: r.searchedAt }));
    }

    // Top trending sneakers based on inventory search count or latest popular releases
    const rawTrending = await ProductModel.find({
      ...(await approvedStoreMatch()),
      availability: { $in: ['Active', 'In Stock'] },
    })
      .select('name brand images price styleCode sneakerAttributes retailerId type categoryId')
      .sort({ totalSearchCount: -1, createdAt: -1 })
      .limit(6)
      .lean();

    const trendingProducts = await attachOffers(rawTrending as any[]);

    return {
      recentSearches,
      trendingProducts,
    };
  }

  /**
   * Delete specific recent search
   */
  static async deleteRecentSearch(userDetails: IJwtPayload, searchId: string) {
    const { profileId } = userDetails;
    if (!mongoose.Types.ObjectId.isValid(searchId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid recent search id.');
    }
    const deleted = await RecentSearchModel.findOneAndDelete({
      _id: searchId,
      buyerId: profileId,
    });
    if (!deleted) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Recent search not found.');
    }
    return { _id: deleted._id };
  }
}

