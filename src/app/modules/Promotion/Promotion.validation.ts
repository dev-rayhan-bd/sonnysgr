import { z } from "zod";
import {
  ENUM_PROMOTION_DISCOUNT_KIND,
  ENUM_PROMOTION_RECEIVER_TYPE,
  ENUM_PROMOTION_SEND_METHOD,
  ENUM_PROMOTION_STATUS,
  ENUM_PROMOTION_TYPE,
} from "../../../utilities/enum";

const futureDate = z.coerce
  .date({ error: "scheduledAt must be a valid date." })
  .refine((d) => d.getTime() > Date.now(), "scheduledAt must be in the future.");

/**
 * These endpoints are multipart/form-data, so a nested object or a list arrives either as a
 * JSON string ("{\"kind\":\"PERCENT\"}", "[\"Jordan\"]"), as a comma-separated string, or —
 * when the client repeats the field — as a real array. Accept all three shapes.
 */
const jsonish = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return value;
      }
    }
    return value;
  }, schema);

const stringList = jsonish(
  z.union([
    z.array(z.string().trim().min(1).max(60)).max(25),
    // A bare "Jordan, Air Max" from the keyword box
    z.string().transform((s) =>
      s
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    ),
  ])
).optional();

const discountSchema = jsonish(
  z
    .object({
      kind: z.nativeEnum(ENUM_PROMOTION_DISCOUNT_KIND),
      value: z.coerce.number().min(0).max(1_000_000).optional(),
      label: z.string().trim().max(120).optional(),
    })
    .refine(
      (d) =>
        d.kind !== ENUM_PROMOTION_DISCOUNT_KIND.PERCENT ||
        (typeof d.value === "number" && d.value > 0 && d.value <= 100),
      { message: "A percent discount must be between 1 and 100.", path: ["value"] }
    )
    .refine(
      (d) =>
        d.kind !== ENUM_PROMOTION_DISCOUNT_KIND.AMOUNT ||
        (typeof d.value === "number" && d.value > 0),
      { message: "An amount discount must be greater than 0.", path: ["value"] }
    )
    .refine(
      (d) => d.kind !== ENUM_PROMOTION_DISCOUNT_KIND.CUSTOM || !!d.label,
      { message: "A custom discount needs a label describing the offer.", path: ["label"] }
    )
).optional();

const recipientsSchema = jsonish(
  z.union([
    z.array(z.nativeEnum(ENUM_PROMOTION_RECEIVER_TYPE)).min(1).max(3),
    z.nativeEnum(ENUM_PROMOTION_RECEIVER_TYPE).transform((v) => [v]),
    z.string().transform((s) =>
      s
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
    ),
  ])
).optional();

const createNewPromotionValidation = z.object({
  body: z.object({
    title: z.string().min(1, "Title is required"),
    content: z.string().min(1, "Content is required"),
    type: z.nativeEnum(ENUM_PROMOTION_TYPE),
    // Step 2 of the wizard is multi-select; `recepient` alone is accepted for older clients
    recipients: recipientsSchema,
    recepient: z.nativeEnum(ENUM_PROMOTION_RECEIVER_TYPE).optional(),
    // The push notification composer on step 1, separate from the promotion's own copy
    pushTitle: z.string().trim().max(120).optional(),
    pushBody: z.string().trim().max(200).optional(),
    sendMethod: z.nativeEnum(ENUM_PROMOTION_SEND_METHOD),
    /**
     * How long the promotion runs. Send EITHER `duration` (hours) OR `endAt`, which is what
     * the "Ends Fri, Dec 4, 9:31 AM" picker produces. `endAt` wins when both arrive.
     */
    duration: z.coerce.number().min(1, "Minimum 1 hour required.").optional(),
    endAt: futureDate.optional(),
    /** When the promotion starts. Alias of `scheduledAt`; omit for "Immediately". */
    startAt: futureDate.optional(),
    scheduledAt: futureDate.optional(),
    discount: discountSchema,
    keywords: stringList,
    categories: stringList,
    /** Only for "My Size Audience"; the sizes this drop is aimed at. */
    targetSizes: jsonish(
      z.union([
        z.array(z.coerce.number().positive().max(60)).max(20),
        z.string().transform((s) =>
          s
            .split(",")
            .map((p) => Number(p.trim()))
            .filter((n) => Number.isFinite(n) && n > 0)
        ),
      ])
    ).optional(),
    // type: z.enum(Object.values(ENUM_PROMOTION_TYPE) as [string, ...string[]]),
    // recepient: z.enum(Object.values(ENUM_PROMOTION_RECEIVER_TYPE) as [string, ...string[]]),
    // sendMethod: z.enum(Object.values(ENUM_PROMOTION_SEND_METHOD) as [string, ...string[]]),
  })
    .refine(
      (b) =>
        b.sendMethod !== ENUM_PROMOTION_SEND_METHOD.SCHEDULED || !!(b.scheduledAt || b.startAt),
      { message: "scheduledAt is required for a scheduled promotion.", path: ["scheduledAt"] }
    )
    // Without one of these the promotion would have no end, so it would never expire
    .refine((b) => b.duration !== undefined || !!b.endAt, {
      message: "Send either duration (hours) or endAt.",
      path: ["duration"],
    })
    // A window that closes before it opens would expire on the next cron tick
    .refine(
      (b) => {
        if (!b.endAt) return true;
        const start = b.scheduledAt || b.startAt;
        return !start || b.endAt.getTime() > new Date(start).getTime();
      },
      { message: "endAt must be after the start time.", path: ["endAt"] }
    )
    // One of the two must arrive: both optional individually, but a promotion with no
    // audience would be created and then reach nobody.
    .refine((b) => (b.recipients && b.recipients.length > 0) || !!b.recepient, {
      message: "Pick at least one audience.",
      path: ["recipients"],
    }),
});

// Content fields only. Other fields (status, isActive, sendMethod…) are ignored by the service whitelist.
const editPromotionValidation = z.object({
  params: z.object({ id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid promotion id.") }),
  body: z
    .object({
      title: z.string().trim().min(1, "Title cannot be empty").optional(),
      content: z.string().trim().min(1, "Content cannot be empty").optional(),
      type: z.nativeEnum(ENUM_PROMOTION_TYPE).optional(),
      recipients: recipientsSchema,
      recepient: z.nativeEnum(ENUM_PROMOTION_RECEIVER_TYPE).optional(),
      duration: z.coerce.number().min(1, "Minimum 1 hour required.").optional(),
      scheduledAt: futureDate.optional(),
      discount: discountSchema,
      keywords: stringList,
      categories: stringList,
    }),
});

/** Sending a saved draft: now, or at a time. */
const publishPromotionValidation = z.object({
  params: z.object({ id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid promotion id.") }),
  body: z
    .object({
      sendMethod: z
        .enum([ENUM_PROMOTION_SEND_METHOD.SEND_NOW, ENUM_PROMOTION_SEND_METHOD.SCHEDULED])
        .optional(),
      scheduledAt: futureDate.optional(),
      endAt: futureDate.optional(),
      duration: z.coerce.number().min(1, "Minimum 1 hour required.").optional(),
    })
    .refine(
      (b) => b.sendMethod !== ENUM_PROMOTION_SEND_METHOD.SCHEDULED || !!b.scheduledAt,
      { message: "scheduledAt is required to schedule a draft.", path: ["scheduledAt"] }
    ),
});

/** The Promotions list: tab filter, search, pagination. */
const promotionListQueryValidation = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    searchTerm: z.string().optional(),
    search: z.string().optional(),
    sort: z.string().optional(),
    isActive: z.enum(["true", "false"]).optional(),
    // "All" is the unfiltered tab, not a stored status
    status: z
      .enum([
        "All",
        ENUM_PROMOTION_STATUS.DRAFT,
        ENUM_PROMOTION_STATUS.SCHEDULED,
        ENUM_PROMOTION_STATUS.ACTIVE,
        ENUM_PROMOTION_STATUS.ENDED,
        ENUM_PROMOTION_STATUS.EXPIRED,
      ])
      .optional(),
  }),
});

const validateLatLongSchema = z.object({
  query: z.object({
    latitude: z.coerce.number().refine((value) => value >= -90 && value <= 90, {
      message: "Latitude must be between -90 and 90",
    }),
    // .optional(),

    longitude: z.coerce.number().refine((value) => value >= -180 && value <= 180, {
      message: "Longitude must be between -180 and 180",
    }),
  }),
});

const promotionIdParamValidation = z.object({
  params: z.object({ id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid promotion id.") }),
});

const PromotionValidations = {
  promotionIdParamValidation,
  createNewPromotionValidation,
  editPromotionValidation,
  publishPromotionValidation,
  promotionListQueryValidation,
  validateLatLongSchema,
};

export default PromotionValidations;
