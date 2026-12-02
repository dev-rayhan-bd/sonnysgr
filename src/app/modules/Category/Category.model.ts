import { model, models, Schema, Model } from "mongoose";
import { ICategory } from "./Category.interface";

/**
 * Product categories the admin maintains.
 *
 * Until this existed, a "category" was a hardcoded string compared by spelling in several
 * places at once — the store page chips, promotion targeting and the product `type` enum —
 * so an admin could not add one and a typo silently returned an empty grid.
 *
 * `slug` is the stable key everything else stores and compares. Renaming a category changes
 * only its display `name`, so nothing that referenced it breaks.
 */
const CategorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: "" },
    image: { type: String, default: "" },
    /**
     * The legacy `Product.type` value this category stands for, so products saved before
     * categories existed still answer a category filter. Null for an admin's new category.
     */
    legacyType: { type: String, default: null },
    isActive: { type: Boolean, default: true, index: true },
    /** Controls the order of the chips in the app; ties fall back to name. */
    sortOrder: { type: Number, default: 0 },
    productCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// The buyer-facing chip list: active categories in display order
CategorySchema.index({ isActive: 1, sortOrder: 1, name: 1 });

export const CategoryModel: Model<ICategory> =
  (models.Category as Model<ICategory>) || model<ICategory>("Category", CategorySchema);

export default CategoryModel;
