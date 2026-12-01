import { z } from "zod";

        
const addToWishListValidation = z.object({
    query: z.object({
        productId: z.string().length(24, "Invalid product ID"),
        retailerId: z.string().length(24, "Invalid retailer ID")
    }),
});

const validateLatLongTofilterNearbyUsers = z.object({
    query: z.object({
            latitude: z.coerce
                .number()
                .refine((value) => value >= -90 && value <= 90, {
                     message: "Latitude must be between -90 and 90",
                }),
        // .optional(),

            longitude: z.coerce
            .number()
            .refine((value) => value >= -180 && value <= 180, {
                message: "Longitude must be between -180 and 180",
            })
    }),
});

const objectIdParam = z.object({
    params: z.object({
        id: z.string().regex(/^[0-9a-fA-F]{24}$/, "A valid 24-character ID is required"),
    }),
});

const EngagementValidations = {
    addToWishListValidation ,
    validateLatLongTofilterNearbyUsers,
    // The routes referenced this name while it did not exist, so the guards stayed commented out
    followRetailerZodSchema: objectIdParam,
    followUserZodSchema: objectIdParam,
    idParamZodSchema: objectIdParam
};

export default EngagementValidations;