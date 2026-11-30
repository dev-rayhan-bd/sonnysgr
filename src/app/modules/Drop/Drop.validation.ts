import { z } from "zod";

const dropIdParams = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid drop ID format."),
});

const setDropReminderValidation = z.object({
  params: dropIdParams,
  body: z
    .object({
      remindAt: z.string().datetime({ offset: true, message: "remindAt must be an ISO-8601 date-time." }).optional(),
    })
    .optional(),
});

const removeDropReminderValidation = z.object({
  params: dropIdParams,
});

const DropValidations = {
  setDropReminderValidation,
  removeDropReminderValidation,
};

export default DropValidations;
