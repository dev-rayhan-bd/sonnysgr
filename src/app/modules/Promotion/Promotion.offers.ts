import mongoose from 'mongoose';
import PromotionModel from './Promotion.model';
import escapeRegex from '../../../utilities/escapeRegex';
import { withFlatAttributes } from '../Product/Product.attributes';
import { ENUM_PROMOTION_DISCOUNT_KIND, ENUM_PROMOTION_STATUS } from '../../../utilities/enum';

/**
 * Attaches the running offer to products wherever they are listed.
 *
 * A promotion lives on its own document, so a product knows nothing about being on sale.
 * Without this the buyer only saw a discount after tapping an ad banner, and the same pair
 * browsed normally showed full price. These helpers resolve, for a batch of products, which
 * active promotion applies to each and what it costs under that offer.
 *
 * Checkout charges the discounted price through `resolveOfferPrice`, so the figure a buyer sees
 * here is the figure Stripe takes. A CUSTOM offer ("Buy one get one") has no number to apply and
 * is honoured by the store at pickup.
 */

/** The product fields a promotion is matched against. */
interface IOfferableProduct {
  _id: unknown;
  retailerId: unknown;
  price: number;
  name?: string;
  brand?: string;
  styleCode?: string;
  type?: string;
  categoryId?: unknown;
}

export interface IProductOffer {
  promotionId: string;
  title: string;
  label: string;
  kind: string;
  value: number;
  originalPrice: number;
  /** Null for a CUSTOM offer, whose terms are words rather than arithmetic. */
  discountedPrice: number | null;
  savings: number | null;
  expiresAt: Date | null;
}

/** Promotion category names map onto the product `type` they stand for. */
const CATEGORY_TO_TYPE: Record<string, string> = {
  sneakers: 'Shoes',
  shoes: 'Shoes',
  clothing: 'Clothing',
  accessories: 'Accessories',
};

const priceAfter = (price: number, kind: string, value: number): number | null => {
  if (kind === ENUM_PROMOTION_DISCOUNT_KIND.PERCENT) {
    return Math.max(0, Math.round((price - (price * value) / 100) * 100) / 100);
  }
  if (kind === ENUM_PROMOTION_DISCOUNT_KIND.AMOUNT) {
    return Math.max(0, Math.round((price - value) * 100) / 100);
  }
  // CUSTOM: the terms are free text ("Buy one get one"), so there is no number to compute
  return null;
};

/** Does this promotion's targeting cover this product? Empty targeting means the whole store. */
const matchesProduct = (promotion: any, product: IOfferableProduct): boolean => {
  const keywords: string[] = promotion.targeting?.keywords || [];
  const categoryIds: unknown[] = promotion.targeting?.categoryIds || [];
  const categories: string[] = promotion.targeting?.categories || [];

  if (!keywords.length && !categoryIds.length && !categories.length) return true;

  const haystack = [product.name, product.brand, product.styleCode]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const keywordHit = keywords.some((word) => {
    const term = String(word).trim().toLowerCase();
    return term.length > 0 && haystack.includes(term);
  });
  if (keywordHit) return true;

  // The product's own category, for anything saved since categories existed
  if (
    product.categoryId &&
    categoryIds.some((id) => String(id) === String(product.categoryId))
  ) {
    return true;
  }

  // Older products carry only `type`, so fall back to the category names
  return categories.some(
    (category) => CATEGORY_TO_TYPE[String(category).trim().toLowerCase()] === product.type
  );
};

/**
 * The offer worth showing when several apply: the one that saves the buyer most.
 * A CUSTOM offer wins only when nothing numeric does, since it promises no stated saving.
 */
const bestOfferFor = (promotions: any[], product: IOfferableProduct): IProductOffer | null => {
  let best: IProductOffer | null = null;

  for (const promotion of promotions) {
    if (!promotion.discount?.kind) continue;
    if (!matchesProduct(promotion, product)) continue;

    const kind = promotion.discount.kind;
    const value = Number(promotion.discount.value) || 0;
    const discountedPrice = priceAfter(product.price, kind, value);
    const savings = discountedPrice === null ? null : Math.round((product.price - discountedPrice) * 100) / 100;

    const offer: IProductOffer = {
      promotionId: String(promotion._id),
      title: promotion.title,
      label: promotion.discount.label || '',
      kind,
      value,
      originalPrice: product.price,
      discountedPrice,
      savings,
      expiresAt: promotion.expiresAt || null,
    };

    if (!best) {
      best = offer;
      continue;
    }
    // Prefer a real saving; between two real ones prefer the larger
    if (best.savings === null && offer.savings !== null) best = offer;
    else if (best.savings !== null && offer.savings !== null && offer.savings > best.savings) {
      best = offer;
    }
  }

  return best;
};

/** Every running promotion for the given stores, in one query. */
export const activePromotionsForStores = async (
  retailerIds: (mongoose.Types.ObjectId | string)[]
): Promise<Map<string, any[]>> => {
  const ids = [...new Set(retailerIds.map(String))]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  const byStore = new Map<string, any[]>();
  if (!ids.length) return byStore;

  // The window is checked here too: the expiry cron runs every 10 minutes, and a price must
  // not stay discounted for those minutes after the store's stated end time.
  const now = new Date();
  const promotions = await PromotionModel.find({
    retailerID: { $in: ids },
    status: ENUM_PROMOTION_STATUS.ACTIVE,
    isActive: true,
    discount: { $ne: null },
    startAt: { $lte: now },
    expiresAt: { $gt: now },
  })
    .select('retailerID title discount targeting expiresAt')
    .lean<any[]>();

  for (const promotion of promotions) {
    const key = String(promotion.retailerID);
    byStore.set(key, [...(byStore.get(key) || []), promotion]);
  }

  return byStore;
};

/**
 * Attach `offer` to each product in a list.
 *
 * One promotion query for the whole batch, so a 20-product page costs a single extra read
 * rather than one per product.
 */
export const attachOffers = async <T extends IOfferableProduct>(
  products: T[]
): Promise<(T & { offer: IProductOffer | null })[]> => {
  if (!products.length) return [];

  const byStore = await activePromotionsForStores(products.map((p) => p.retailerId as string));

  // Every buyer product read passes through here, so this is also where condition/colorway
  // are lifted next to the nested sneakerAttributes the document stores them in.
  return products.map((product) => ({
    ...withFlatAttributes(product),
    offer: bestOfferFor(byStore.get(String(product.retailerId)) || [], product),
  }));
};

/** The same thing for a single product, e.g. the product detail screen. */
export const attachOffer = async <T extends IOfferableProduct>(
  product: T
): Promise<T & { offer: IProductOffer | null }> => {
  const [withOffer] = await attachOffers([product]);
  return withOffer;
};

/**
 * What one unit costs right now under the store's best running offer.
 *
 * `unitPrice` is the size's own price, which can differ from the product's list price, so the
 * offer is worked out against it rather than against `product.price`.
 */
export const resolveOfferPrice = async (product: IOfferableProduct, unitPrice: number) => {
  const { offer } = await attachOffer({ ...product, price: unitPrice });
  const discounted = offer?.discountedPrice;

  return {
    unitPrice: discounted === null || discounted === undefined ? unitPrice : discounted,
    originalUnitPrice: unitPrice,
    offer,
  };
};

export default { attachOffers, attachOffer, activePromotionsForStores, resolveOfferPrice };
