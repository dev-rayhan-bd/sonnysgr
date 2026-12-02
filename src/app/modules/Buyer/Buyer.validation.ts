import { z } from "zod";

        
const getBuyerNearbyProductValidation = z.object({
    query: z.object({
        productType: z.string().optional(),
        latitude: z.coerce
            .number()
            .refine((value) => value >= -90 && value <= 90, {
                    message: "Latitude must be between -90 and 90",
            }),
            //.optional(),

        longitude: z.coerce
        .number()
        .refine((value) => value >= -180 && value <= 180, {
            message: "Longitude must be between -180 and 180",
        })
    }),
});

const completeBuyerProfileValidation = z.object({
    body: z.object({
        latitude: z.coerce
            .number()
            .refine((value) => value >= -90 && value <= 90, {
                message: "Latitude must be between -90 and 90",
            }),
        longitude: z.coerce
            .number()
            .refine((value) => value >= -180 && value <= 180, {
                message: "Longitude must be between -180 and 180",
            }),
        shoosize: z.number(),
        type: z.enum(["man", "woman", "kid", ""]),
        nearbystores: z.array(z.string()),
        notficationprefernce: z.object({
            isRestockInMyShoeSize: z.boolean(),
            isNearbyStoreAlert: z.boolean(),
            isFollowStoreDrops: z.boolean(),
            isPriceDrop: z.boolean(),
            isWantedPairAlert: z.boolean(),
            isGoSneakerAnnouncement: z.boolean(),
        }),
        barnads: z.array(z.string()),
        email: z.string().email().optional(),
    }),
});

const applyReferralCodeValidation = z.object({
  body: z.object({
    referralCode: z.string().min(4, "Valid referral code is required"),
  }),
});

/**
 * POST /buyer/set-buyer-shoe-size takes the array itself as the body, e.g.
 * `[{ "label": "US M", "size": 10 }]`. It was unvalidated, so anything the client sent
 * reached the profile: a bare object, an empty array, `size: 0` or a negative size.
 * The first entry also becomes the buyer's primary `shoeSize`, which drives size-match
 * discovery, so a junk value quietly breaks their whole feed.
 */
const setBuyerShoeSizeValidation = z.object({
  body: z
    .array(
      z.object({
        label: z.string().trim().min(1, "label is required"),
        size: z
          .union([z.number(), z.string()])
          .transform((value) => Number(value))
          .refine(
            (value) => Number.isFinite(value) && value > 0,
            "size must be a number greater than 0"
          )
          // Covers US and UK numbering as well as EU, which runs into the high 40s
          .refine((value) => value <= 60, "size is above the allowed maximum"),
      }),
      { message: "Body must be an array of { label, size } entries" }
    )
    .min(1, "At least one shoe size is required")
    .max(20, "At most 20 shoe sizes can be saved"),
});

/** Same shape of gap: the body is a raw array of brand names, previously unchecked. */
const addBuyerInterestedBrandsValidation = z.object({
  body: z
    .array(z.string().trim().min(1, "Brand name cannot be empty").max(60), {
      message: "Body must be an array of brand names",
    })
    .min(1, "At least one brand is required")
    .max(50, "At most 50 brands can be saved"),
});

const storeIdParam = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, "A valid 24-character store ID is required"),
});

/** Store page header; coordinates are optional and only affect the distance figure. */
const storePageValidation = z.object({
  params: storeIdParam,
  query: z.object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  }),
});

/** The store's product grid: category chips, size, search, sort, pagination, promotion link. */
const storeProductsValidation = z.object({
  params: storeIdParam,
  query: z.object({
    // "All", a gender chip, or an admin-managed category's id or slug. An unknown value is
    // rejected by the service with the category name in the message, not by a fixed list here.
    category: z.string().trim().min(1).max(60).optional(),
    size: z.string().trim().max(10).optional(),
    brand: z.string().trim().max(60).optional(),
    searchTerm: z.string().trim().max(100).optional(),
    search: z.string().trim().max(100).optional(),
    sort: z.enum(["newest", "price-low", "price-high", "name"]).optional(),
    promotionId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid promotion id").optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

const BuyerValidations = {
    getBuyerNearbyProductValidation,
    completeBuyerProfileValidation,
    applyReferralCodeValidation,
    setBuyerShoeSizeValidation,
    addBuyerInterestedBrandsValidation,
    storePageValidation,
    storeProductsValidation
 };

export default BuyerValidations;