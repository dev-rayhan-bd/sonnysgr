import { z } from "zod";

const createRefundRequestValidation = z.object({
  body: z.object({
    orderId: z.string().min(1, "orderId is required"),
    reason: z.enum([
      "Item not as described",
      "Wrong item received",
      "Damaged item",
      "Never received",
      "Changed my mind",
      "Other",
    ]),
    description: z.string().max(500).optional(),
    requestedAmount: z.number().positive().optional(),
    attachments: z.array(z.string()).optional(),
  }),
});

const resolveRefundValidation = z.object({
  body: z.object({
    approvedAmount: z.number().min(0).optional(),
    retailerNote: z.string().max(500).optional(),
  }),
});

const RefundValidations = {
  createRefundRequestValidation,
  resolveRefundValidation,
};

export default RefundValidations;
