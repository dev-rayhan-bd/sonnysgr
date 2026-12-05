import mongoose from "mongoose";
import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";
import CategoryModel from "./Category.model";
import { ICategory } from "./Category.interface";
import { ProductModel } from "../Product/Product.model";
import PromotionModel from "../Promotion/Promotion.model";
import QueryBuilder from "../../builder/QueryBuilder";
import { uploadToCloud } from "../../../helper/cloudStorage";

/** "Men's Sneakers" -> "mens-sneakers". The stable key everything else stores. */
export const toSlug = (name: string): string =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const findOrThrow = async (id: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(StatusCodes.BAD_REQUEST, "Invalid category ID format.");
  }
  const category = await CategoryModel.findById(id);
  if (!category) {
    throw new AppError(StatusCodes.NOT_FOUND, "Category not found.");
  }
  return category;
};

/** Admin: create a category. The slug is derived, so two names cannot collide silently. */
const createCategory = async (payload: Partial<ICategory>, file?: Express.Multer.File) => {
  const name = String(payload.name || "").trim();
  const slug = payload.slug ? toSlug(payload.slug) : toSlug(name);

  if (!slug) {
    throw new AppError(StatusCodes.BAD_REQUEST, "Category name must contain letters or numbers.");
  }

  const existing = await CategoryModel.findOne({ slug }).lean();
  if (existing) {
    throw new AppError(StatusCodes.CONFLICT, `A category "${existing.name}" already exists.`);
  }

  let image = payload.image || "";
  if (file) {
    const uploaded = await uploadToCloud(file, "categories");
    image = uploaded.url;
  }

  // A new category goes to the end of the chips unless the admin placed it. Defaulting to 0
  // would push every new category in front of the ones already there.
  let sortOrder = payload.sortOrder;
  if (sortOrder === undefined || sortOrder === null) {
    const last = await CategoryModel.findOne({}).sort({ sortOrder: -1 }).select("sortOrder").lean();
    sortOrder = (last?.sortOrder ?? 0) + 1;
  }

  return await CategoryModel.create({
    name,
    slug,
    description: payload.description || "",
    image,
    legacyType: payload.legacyType || null,
    isActive: payload.isActive ?? true,
    sortOrder,
  });
};

/** Admin list: searchable and paginated. */
const getAllCategories = async (query: Record<string, unknown>) => {
  const filter: Record<string, unknown> = {};
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === "true" || query.isActive === true;
  }

  const { isActive: _handled, ...builderQuery } = query;

  const queryBuilder = new QueryBuilder(CategoryModel.find(filter), builderQuery)
    .search(["name", "slug", "description"])
    .filter()
    .sort()
    .paginate();

  const [rawData, meta] = await Promise.all([
    queryBuilder.modelQuery.lean<ICategory[]>(),
    queryBuilder.countTotal(),
  ]);

  const counts = await Promise.all(
    rawData.map((category) => ProductModel.countDocuments(categoryProductMatch(category)))
  );

  const data = rawData.map((category, index) => ({
    ...category,
    productCount: counts[index],
  }));

  return { meta, data };
};

/**
 * The chips the app draws: active categories only, in display order, each with how many
 * products are live in it right now so an empty chip can be hidden.
 */
const getActiveCategories = async (retailerId?: string) => {
  const categories = await CategoryModel.find({ isActive: true })
    .sort({ sortOrder: 1, name: 1 })
    .lean<ICategory[]>();

  const scope: Record<string, unknown> = {};
  if (retailerId && mongoose.Types.ObjectId.isValid(retailerId)) {
    scope.retailerId = new mongoose.Types.ObjectId(retailerId);
  }

  const counts = await Promise.all(
    categories.map((category) =>
      ProductModel.countDocuments({ ...scope, ...categoryProductMatch(category) })
    )
  );

  return categories.map((category, index) => ({
    _id: category._id,
    name: category.name,
    slug: category.slug,
    image: category.image,
    productCount: counts[index],
  }));
};

/**
 * How a product is matched to a category.
 *
 * New products carry `categoryId`. Products saved before categories existed only have the
 * old `type` string, so a category that stands for one of those also matches by `legacyType`.
 */
export const categoryProductMatch = (category: Pick<ICategory, "_id" | "legacyType">) => {
  const clauses: Record<string, unknown>[] = [{ categoryId: category._id }];
  if (category.legacyType) clauses.push({ categoryId: null, type: category.legacyType });
  return { $or: clauses };
};

const getCategoryById = async (id: string) => {
  const category = await findOrThrow(id);
  const productCount = await ProductModel.countDocuments(categoryProductMatch(category));
  return { ...category.toObject(), productCount };
};

/** Admin: rename, re-image, reorder or deactivate. The slug only changes when asked. */
const updateCategory = async (
  id: string,
  payload: Partial<ICategory>,
  file?: Express.Multer.File
) => {
  const category = await findOrThrow(id);

  if (payload.slug !== undefined) {
    const slug = toSlug(payload.slug);
    if (!slug) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Slug must contain letters or numbers.");
    }
    const clash = await CategoryModel.findOne({ slug, _id: { $ne: category._id } }).lean();
    if (clash) {
      throw new AppError(StatusCodes.CONFLICT, `The slug "${slug}" is already in use.`);
    }
    category.slug = slug;
  }

  if (payload.name !== undefined) category.name = String(payload.name).trim();
  if (payload.description !== undefined) category.description = payload.description;
  if (payload.legacyType !== undefined) category.legacyType = payload.legacyType;
  if (payload.isActive !== undefined) category.isActive = payload.isActive;
  if (payload.sortOrder !== undefined) category.sortOrder = Number(payload.sortOrder);

  if (file) {
    const uploaded = await uploadToCloud(file, "categories");
    category.image = uploaded.url;
  } else if (payload.image !== undefined) {
    category.image = payload.image;
  }

  await category.save();
  return category;
};

/**
 * Admin: delete a category.
 *
 * Refused while products or promotions still point at it, because removing it would leave
 * them filed under an id that resolves to nothing. Deactivating hides it without orphaning
 * anything, so the error says so.
 */
const deleteCategory = async (id: string) => {
  const category = await findOrThrow(id);

  const [productCount, promotionCount] = await Promise.all([
    ProductModel.countDocuments({ categoryId: category._id }),
    PromotionModel.countDocuments({ "targeting.categoryIds": category._id }),
  ]);

  if (productCount > 0 || promotionCount > 0) {
    throw new AppError(
      StatusCodes.CONFLICT,
      `"${category.name}" is used by ${productCount} product(s) and ${promotionCount} promotion(s). ` +
        `Move them first, or set isActive to false to hide this category instead.`
    );
  }

  await CategoryModel.deleteOne({ _id: category._id });
  return { _id: category._id };
};

/** Resolve slugs or ids coming from a client into real categories. */
export const resolveCategories = async (values: unknown): Promise<ICategory[]> => {
  const list = Array.isArray(values) ? values : [values];
  const ids: mongoose.Types.ObjectId[] = [];
  const slugs: string[] = [];

  for (const value of list) {
    const raw = String(value ?? "").trim();
    if (!raw) continue;
    if (mongoose.Types.ObjectId.isValid(raw)) ids.push(new mongoose.Types.ObjectId(raw));
    else slugs.push(toSlug(raw));
  }

  if (!ids.length && !slugs.length) return [];

  return await CategoryModel.find({
    $or: [{ _id: { $in: ids } }, { slug: { $in: slugs } }],
  }).lean<ICategory[]>();
};

const CategoryServices = {
  createCategory,
  getAllCategories,
  getActiveCategories,
  getCategoryById,
  updateCategory,
  deleteCategory,
};

export default CategoryServices;
