import { z } from "zod";

const objectIdParam = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, "A valid 24-character category ID is required"),
});

/** Category admin screens post multipart (an optional image), so values arrive as strings. */
const formBoolean = z.union([z.boolean(), z.enum(["true", "false"])]).optional();

const createCategoryValidation = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Category name is required").max(60),
    slug: z.string().trim().max(60).optional(),
    description: z.string().trim().max(500).optional(),
    image: z.string().trim().max(500).optional(),
    // Set only when the category stands for an existing Product.type ("Shoes", "Clothing")
    legacyType: z.enum(["Shoes", "Clothing", "Accessories"]).optional(),
    isActive: formBoolean,
    sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  }),
});

const updateCategoryValidation = z.object({
  params: objectIdParam,
  body: z
    .object({
      name: z.string().trim().min(1, "Category name cannot be empty").max(60).optional(),
      slug: z.string().trim().min(1).max(60).optional(),
      description: z.string().trim().max(500).optional(),
      image: z.string().trim().max(500).optional(),
      legacyType: z.enum(["Shoes", "Clothing", "Accessories"]).nullable().optional(),
      isActive: formBoolean,
      sortOrder: z.coerce.number().int().min(0).max(999).optional(),
    })
    .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update." }),
});

const categoryIdParamValidation = z.object({ params: objectIdParam });

const categoryListQueryValidation = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    searchTerm: z.string().trim().max(100).optional(),
    search: z.string().trim().max(100).optional(),
    sort: z.string().trim().max(60).optional(),
    isActive: z.enum(["true", "false"]).optional(),
  }),
});

const activeCategoryQueryValidation = z.object({
  query: z.object({
    // Counts are scoped to one store when the chips are drawn on a store page
    retailerId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid store id").optional(),
  }),
});

const CategoryValidations = {
  createCategoryValidation,
  updateCategoryValidation,
  categoryIdParamValidation,
  categoryListQueryValidation,
  activeCategoryQueryValidation,
};

export default CategoryValidations;
