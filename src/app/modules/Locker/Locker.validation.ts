import { z } from "zod";

const toggleItemPrivacyValidation = z.object({
  params: z.object({
    id: z.string().min(24, "Valid 24-character Locker Item ID required"),
  }),
  body: z.object({
    isPublic: z.boolean().or(z.enum(["true", "false"])),
  }),
});

const toggleCollectionPrivacyValidation = z.object({
  body: z.object({
    isPublic: z.boolean().or(z.enum(["true", "false"])),
  }),
});

const communityQueryValidation = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    searchTerm: z.string().optional(),
    city: z.string().optional(),
    brand: z.string().optional(),
    size: z.string().optional(),
  }),
});

const collectorParamValidation = z.object({
  params: z.object({
    buyerId: z.string().min(24, "Valid 24-character Buyer ID required"),
  }),
});

const objectIdParam = z.object({
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, "A valid 24-character Locker Item ID is required"),
  }),
});

const CONDITIONS = [
  "Brand New / Deadstock",
  "Like New (9.5/10)",
  "VNDS (9/10)",
  "Good (8/10)",
  "Used / Worn",
] as const;

const BOX_CONDITIONS = [
  "Original Box (Good)",
  "Original Box (Damaged)",
  "Replacement Box",
  "No Box",
] as const;

/** These routes are multipart/form-data, so every field arrives as a string. */
const formNumber = (label: string, min: number, max: number) =>
  z
    .union([z.number(), z.string()])
    .transform((value) => Number(value))
    .refine(
      (value) => Number.isFinite(value) && value >= min && value <= max,
      `${label} must be between ${min} and ${max}`
    );

const formBoolean = z.union([z.boolean(), z.enum(["true", "false"])]).optional();

/** Multer puts repeated fields in an array and a single one in a plain string. */
const accessories = z.union([z.string(), z.array(z.string())]).optional();

const addLockerItemValidation = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Sneaker name is required").max(120),
    brand: z.string().trim().min(1, "Brand is required").max(60),
    size: z.union([z.string().trim().min(1), z.number()]),
    condition: z.enum(CONDITIONS),
    askingPrice: formNumber("askingPrice", 1, 1_000_000),
    styleCode: z.string().trim().max(60).optional(),
    colorway: z.string().trim().max(120).optional(),
    boxCondition: z.enum(BOX_CONDITIONS).optional(),
    accessories,
    description: z.string().max(1000).optional(),
    isPublic: formBoolean,
    isAvailableForTradeIn: formBoolean,
    city: z.string().trim().max(100).optional(),
    longitude: formNumber("longitude", -180, 180).optional(),
    latitude: formNumber("latitude", -90, 90).optional(),
  }),
});

/** Same shape as add, but every field optional: a partial edit must not wipe the rest. */
const updateLockerItemValidation = z.object({
  params: objectIdParam.shape.params,
  body: addLockerItemValidation.shape.body.partial(),
});

const LockerValidations = {
  toggleItemPrivacyValidation,
  toggleCollectionPrivacyValidation,
  communityQueryValidation,
  collectorParamValidation,
  addLockerItemValidation,
  updateLockerItemValidation,
  lockerItemParamValidation: objectIdParam,
};

export default LockerValidations;

