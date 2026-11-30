import { z } from "zod";

const objectId = (label: string) => z.string().regex(/^[0-9a-fA-F]{24}$/, `Invalid ${label} format.`);

// Multipart sends numbers as strings; an empty field means "not provided"
const optionalMoney = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().pipe(schema).optional());

const REFUND_REASONS = [
  "Item not as described",
  "Wrong item received",
  "Damaged item",
  "Never received",
  "Changed my mind",
  "Other",
] as const;

const createRefundRequestValidation = z.object({
  body: z.object({
    orderId: objectId("order ID"),
    reason: z.enum(REFUND_REASONS),
    description: z.string().max(500).optional(),
    requestedAmount: optionalMoney(z.number().positive("requestedAmount must be greater than 0.")),
  }),
});

const refundIdParams = z.object({ id: objectId("refund ID") });

const refundByIdValidation = z.object({ params: refundIdParams });

const eligibilityValidation = z.object({
  params: z.object({ orderId: objectId("order ID") }),
});

const approveRefundValidation = z.object({
  params: refundIdParams,
  body: z.object({
    approvedAmount: z.number().min(0).optional(),
    retailerNote: z.string().max(500).optional(),
  }),
});

const rejectRefundValidation = z.object({
  params: refundIdParams,
  body: z.object({
    retailerNote: z.string().max(500).optional(),
  }),
});

const RefundValidations = {
  createRefundRequestValidation,
  refundByIdValidation,
  eligibilityValidation,
  approveRefundValidation,
  rejectRefundValidation,
};

export default RefundValidations;
