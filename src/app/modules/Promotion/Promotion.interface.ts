import { Types } from "mongoose";

/** REQUIREMENTS 17.2: % off, $ off, or free-text terms the store writes itself. */
export interface IPromotionDiscount {
    kind: string; // ENUM_PROMOTION_DISCOUNT_KIND
    value: number; // percent when PERCENT, currency amount when AMOUNT, 0 for CUSTOM
    label: string; // what the buyer reads, e.g. "20% off" or "Buy one get one"
}

/** REQUIREMENTS 17.2: which stock the promotion is about. Empty means the whole store. */
export interface IPromotionTargeting {
    keywords: string[];
    /** Admin-managed categories this offer covers. */
    categoryIds?: Types.ObjectId[];
    /** Their display names, stored alongside the ids. */
    categories: string[];
}

export interface IPromotion {
    retailerID: Types.ObjectId;
    type: string;
    images: string[];
    title: string;
    content: string;
    /** Push copy, collected separately in the wizard; falls back to title / content. */
    pushTitle?: string;
    pushBody?: string;
    discount?: IPromotionDiscount | null;
    targeting?: IPromotionTargeting;
    /** Only for the "My Size Audience" recipient; empty means every nearby size. */
    targetSizes?: number[];
    /** Every audience the store ticked. Falls back to `recepient` for older promotions. */
    recipients?: string[];
    recepient: string;
    sendMethod: string;
    status: string;
    scheduledAt: Date;
    startAt: Date;
    expiresAt: Date;
    duration: number; //hours
    isActive: boolean;
    /** How many buyers the dispatch actually notified, filled in when the promotion goes live. */
    reach: number;
    dispatchedAt?: Date | null;
    createdAt: Date;
}