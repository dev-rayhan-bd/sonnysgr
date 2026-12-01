import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "A valid 24-character ID is required");

/** Money arrives as a number from JSON and as a string from form-data; accept both, reject nonsense. */
const money = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value > 0, "Amount must be greater than 0")
  .refine((value) => value <= 1_000_000, "Amount is above the allowed maximum");

/** The negotiation window the services clamp to 6-72 hours. */
const durationHours = z
  .union([z.number(), z.string()])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value >= 6 && value <= 72, "durationHours must be between 6 and 72")
  .optional();

const note = z.string().max(500, "Note cannot exceed 500 characters").optional();

const idParam = z.object({ params: z.object({ id: objectId }) });

const sendOfferValidation = z.object({
  body: z.object({
    targetItemId: objectId,
    offerAmount: money,
    offerType: z.enum(["C2B_LOCKER", "B2B_RESELLER"]).optional(),
    durationHours,
    note,
  }),
});

const counterOfferValidation = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    counterAmount: money,
    durationHours,
    note,
  }),
});

const declineOfferValidation = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    reason: z.string().max(500, "Reason cannot exceed 500 characters").optional(),
  }),
});

const verifyDropoffValidation = z.object({
  body: z.object({
    // Issued as GS-DROP-123456; the bare six digits are accepted too. Anchored and
    // character-limited so the value can never be read back as a regex.
    dropoffVerificationCode: z
      .string()
      .trim()
      .regex(/^(GS-DROP-)?[0-9]{6}$/i, "Drop-off code must be GS-DROP-123456 or the 6 digits"),
    offerId: objectId.optional(),
    conditionNotes: z.string().max(1000).optional(),
    addToInventory: z.boolean().or(z.enum(["true", "false"])).optional(),
    listingPrice: money.optional(),
    branchId: objectId.optional(),
  }),
});

const offerListQueryValidation = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    searchTerm: z.string().optional(),
    sort: z.string().optional(),
    status: z
      .enum(["Pending", "Countered", "Accepted", "Declined", "Expired", "Withdrawn", "Completed"])
      .optional(),
    offerType: z.enum(["C2B_LOCKER", "B2B_RESELLER"]).optional(),
  }),
});

export const OfferValidations = {
  sendOfferValidation,
  withdrawOfferValidation: idParam,
  counterOfferValidation,
  acceptOfferValidation: idParam,
  declineOfferValidation,
  verifyDropoffValidation,
  offerListQueryValidation,
  offerDetailsValidation: idParam,
};

export default OfferValidations;
