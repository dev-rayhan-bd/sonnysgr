import mongoose from "mongoose";
import { StatusCodes } from "http-status-codes";
import AppError from "../../../errors/AppError";
import { IJwtPayload } from "../../../../interface/jwt.interface";
import BuyerModel from "../Buyer.model";
import RetailerModel from "../../Retailer/Retailer.model";
import { ProductModel } from "../../Product/Product.model";
import PromotionModel from "../../Promotion/Promotion.model";
import { FollowModel } from "../../Engagement/Engagement.model";
import { ReviewModel } from "../../Engagement/Engagement.model";
import escapeRegex from "../../../../utilities/escapeRegex";
import { attachOffers } from "../../Promotion/Promotion.offers";
import { categoryFilterFor } from "../../Product/Product.category";
import { categoryProductMatch, resolveCategories } from "../../Category/Category.service";
import {
  ENUM_PRODUCT_AVAILABILITY,
  ENUM_PROMOTION_STATUS,
} from "../../../../utilities/enum";

const METERS_PER_MILE = 1609.34;

/** Hidden from the storefront, same rule the catalog uses. */
const HIDDEN_AVAILABILITY = [ENUM_PRODUCT_AVAILABILITY.ON_HOLD];

/**
 * The category chips on a store page. "Sneakers" is the product type `Shoes`; the gendered
 * chips filter the variants rather than the product, because gender lives on each variant.
 */
const CATEGORY_FILTERS: Record<string, Record<string, unknown>> = {
  all: {},
  "men's": { "variant.gender": "Men" },
  mens: { "variant.gender": "Men" },
  men: { "variant.gender": "Men" },
  "women's": { "variant.gender": "Women" },
  womens: { "variant.gender": "Women" },
  women: { "variant.gender": "Women" },
  "kids'": { "variant.gender": "Kids" },
  kids: { "variant.gender": "Kids" },
};

/**
 * Sub-Service backing the buyer's store page: the header the screenshot shows
 * (rating, followers, posts, distance) and the "Available Now" product grid underneath it.
 *
 * It also carries the promotion link: a buyer who taps an ad banner lands here with
 * `promotionId`, and the grid is then narrowed to the stock that promotion is actually about.
 */
export class BuyerStorePageSubService {
  /** Resolve the buyer's coordinates from the query, falling back to their saved location. */
  private static async buyerCoordinates(
    profileId: string,
    query: Record<string, unknown>
  ): Promise<[number, number] | null> {
    const lng = Number(query.longitude ?? query.lng);
    const lat = Number(query.latitude ?? query.lat);
    if (Number.isFinite(lng) && Number.isFinite(lat) && (lng !== 0 || lat !== 0)) {
      return [lng, lat];
    }

    const buyer = (await BuyerModel.findById(profileId).select("location").lean()) as any;
    const coords = buyer?.location?.coordinates;
    return Array.isArray(coords) && (coords[0] !== 0 || coords[1] !== 0)
      ? [coords[0], coords[1]]
      : null;
  }

  /** Straight-line miles between the buyer and the store, or null when either is unknown. */
  private static distanceMiles(
    from: [number, number] | null,
    to: number[] | undefined
  ): number | null {
    if (!from || !Array.isArray(to) || (to[0] === 0 && to[1] === 0)) return null;

    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const [lng1, lat1] = from;
    const [lng2, lat2] = to;
    const earthRadiusMeters = 6371000;

    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    const meters = 2 * earthRadiusMeters * Math.asin(Math.sqrt(a));

    return Math.round((meters / METERS_PER_MILE) * 10) / 10;
  }

  /**
   * Store header: the store itself plus the four figures above the Follow button.
   *
   * An unapproved store is a 404 here for the same reason its products are hidden from the
   * catalog — a buyer must not be able to reach a storefront that has not passed review.
   */
  static async getStorePage(
    userDetails: IJwtPayload,
    retailerId: string,
    query: Record<string, unknown>
  ) {
    const { profileId } = userDetails;

    if (!mongoose.Types.ObjectId.isValid(retailerId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Invalid store ID format.");
    }

    const storeObjectId = new mongoose.Types.ObjectId(retailerId);
    const store = (await RetailerModel.findOne({ _id: storeObjectId, isApproved: true })
      .select("-__v")
      .lean()) as any;

    if (!store) {
      throw new AppError(StatusCodes.NOT_FOUND, "Store not found.");
    }

    const buyerCoords = await this.buyerCoordinates(profileId, query);

    const [followersCount, postsCount, follow, ratingAgg, activePromotions] = await Promise.all([
      FollowModel.countDocuments({ retailerId: storeObjectId }),
      ProductModel.countDocuments({
        retailerId: storeObjectId,
        availability: { $nin: HIDDEN_AVAILABILITY },
      }),
      FollowModel.findOne({ buyerId: profileId, retailerId: storeObjectId }).lean(),
      ReviewModel.aggregate([
        { $match: { retailerId: storeObjectId } },
        { $group: { _id: null, average: { $avg: "$overallrating" }, count: { $sum: 1 } } },
      ]),
      this.getActivePromotions(storeObjectId),
    ]);

    const rating = ratingAgg[0];

    return {
      ...store,
      isFollowing: !!follow,
      stats: {
        rating: rating ? Math.round(rating.average * 10) / 10 : 0,
        reviewsCount: rating?.count || 0,
        followersCount,
        postsCount,
        distanceMiles: this.distanceMiles(buyerCoords, store.location?.coordinates),
      },
      /** Live offers from this store, so the page can show the banner and its category chips. */
      activePromotions,
    };
  }

  /** The store's running promotions, trimmed to what a storefront needs to render. */
  private static async getActivePromotions(storeObjectId: mongoose.Types.ObjectId) {
    const promotions = await PromotionModel.find({
      retailerID: storeObjectId,
      status: ENUM_PROMOTION_STATUS.ACTIVE,
      isActive: true,
    })
      .select("title content images discount targeting type expiresAt")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean<any[]>();

    return promotions.map((p) => ({
      _id: p._id,
      type: p.type,
      title: p.title,
      content: p.content,
      image: p.images?.[0] || "",
      discount: p.discount || null,
      categories: p.targeting?.categories || [],
      keywords: p.targeting?.keywords || [],
      expiresAt: p.expiresAt,
    }));
  }

  /**
   * The "Available Now" grid, and the same endpoint behind "See all".
   *
   * `promotionId` is what makes an ad banner lead somewhere useful: it narrows the grid to the
   * categories and keywords that promotion targets, so the buyer sees the stock the offer is
   * about instead of the whole store.
   */
  static async getStoreProducts(retailerId: string, query: Record<string, unknown>) {
    if (!mongoose.Types.ObjectId.isValid(retailerId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Invalid store ID format.");
    }

    const storeObjectId = new mongoose.Types.ObjectId(retailerId);
    const store = await RetailerModel.findOne({ _id: storeObjectId, isApproved: true })
      .select("_id")
      .lean();

    if (!store) {
      throw new AppError(StatusCodes.NOT_FOUND, "Store not found.");
    }

    const filter: Record<string, any> = {
      retailerId: storeObjectId,
      availability: { $nin: HIDDEN_AVAILABILITY },
    };

    // Category chip. Admin-managed categories win; the gendered chips are still variant
    // filters, because gender lives on a variant rather than on the product.
    const rawCategory = String(query.category ?? "all").trim();
    const genderFilter = CATEGORY_FILTERS[rawCategory.toLowerCase()];

    if (genderFilter !== undefined) {
      Object.assign(filter, genderFilter);
    } else {
      // Throws a clear 400 when the slug or id is unknown
      const resolved = await categoryFilterFor(rawCategory);
      if (resolved) {
        filter.$and = [...(filter.$and || []), resolved.match];
      }
    }

    // Size chip, matched against the variants
    if (query.size !== undefined && query.size !== "") {
      filter["variant.size"] = String(query.size);
    }

    if (query.brand) {
      filter.brand = { $regex: escapeRegex(query.brand), $options: "i" };
    }

    if (query.searchTerm || query.search) {
      const term = escapeRegex(query.searchTerm || query.search);
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: [
            { name: { $regex: term, $options: "i" } },
            { brand: { $regex: term, $options: "i" } },
            { styleCode: { $regex: term, $options: "i" } },
          ],
        },
      ];
    }

    const promotion = await this.applyPromotionFilter(filter, query.promotionId, storeObjectId);

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const sortMap: Record<string, Record<string, 1 | -1>> = {
      newest: { createdAt: -1 },
      "price-low": { price: 1 },
      "price-high": { price: -1 },
      name: { name: 1 },
    };
    const sort = sortMap[String(query.sort ?? "newest")] || sortMap.newest;

    const [rawProducts, total] = await Promise.all([
      ProductModel.find(filter)
        .select("name brand price images type categoryId availability variant styleCode sneakerAttributes createdAt")
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<any[]>(),
      ProductModel.countDocuments(filter),
    ]);

    // costPrice is the store's margin and must never leave the building
    const safeProducts = rawProducts.map((p) => ({
      ...p,
      retailerId: storeObjectId,
      variant: Array.isArray(p.variant)
        ? p.variant.map(({ costPrice: _cp, ...v }: any) => v)
        : p.variant,
      ...(promotion ? { promotion: this.priceWithDiscount(p.price, promotion.discount) } : {}),
    }));

    // Every card shows its own running offer, whether or not the buyer arrived from a banner
    const products = await attachOffers(safeProducts);

    return {
      meta: { page, limit, total, totalPage: Math.ceil(total / limit) || 1 },
      appliedPromotion: promotion
        ? { _id: promotion._id, title: promotion.title, discount: promotion.discount }
        : null,
      data: products,
    };
  }

  /**
   * Narrow the grid to the stock a promotion is about.
   *
   * Returns the promotion when one applies so the caller can also show its discounted price.
   * A promotion that targets nothing in particular is a store-wide offer and adds no filter.
   */
  private static async applyPromotionFilter(
    filter: Record<string, any>,
    promotionId: unknown,
    storeObjectId: mongoose.Types.ObjectId
  ) {
    if (!promotionId || !mongoose.Types.ObjectId.isValid(String(promotionId))) return null;

    const promotion = await PromotionModel.findOne({
      _id: new mongoose.Types.ObjectId(String(promotionId)),
      retailerID: storeObjectId,
      status: ENUM_PROMOTION_STATUS.ACTIVE,
      isActive: true,
    })
      .select("title discount targeting")
      .lean<any>();

    if (!promotion) return null;

    const keywords: string[] = promotion.targeting?.keywords || [];
    const categoryRefs = [
      ...(promotion.targeting?.categoryIds || []),
      ...(promotion.targeting?.categories || []),
    ];

    const clauses: Record<string, unknown>[] = [];

    for (const word of keywords) {
      const term = escapeRegex(word);
      clauses.push(
        { name: { $regex: term, $options: "i" } },
        { brand: { $regex: term, $options: "i" } },
        { styleCode: { $regex: term, $options: "i" } }
      );
    }

    // Resolved through the Category collection, so an admin's own category targets correctly
    // and a product saved before categories existed still matches via its legacy type
    const categories = await resolveCategories(categoryRefs);
    for (const category of categories) {
      clauses.push(categoryProductMatch(category));
    }

    if (clauses.length) {
      filter.$and = [...(filter.$and || []), { $or: clauses }];
    }

    return promotion;
  }

  /** The banner's own discount on the list price. Each card's `offer` carries the price checkout charges. */
  private static priceWithDiscount(price: number, discount: any) {
    if (!discount?.kind) return null;

    let discounted = price;
    if (discount.kind === "PERCENT") discounted = price - (price * Number(discount.value)) / 100;
    else if (discount.kind === "AMOUNT") discounted = price - Number(discount.value);

    const final = Math.max(0, Math.round(discounted * 100) / 100);

    return {
      label: discount.label || "",
      originalPrice: price,
      discountedPrice: discount.kind === "CUSTOM" ? null : final,
    };
  }
}

export default BuyerStorePageSubService;
