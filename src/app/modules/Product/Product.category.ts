import mongoose from 'mongoose';
import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import CategoryModel from '../Category/Category.model';
import { ICategory } from '../Category/Category.interface';
import { categoryProductMatch, toSlug } from '../Category/Category.service';

/**
 * Turn whatever the category dropdown sent into a real category.
 *
 * The client may send an id or a slug, so both are accepted. An unknown or inactive value is
 * an error rather than a silent null: a product filed under nothing would never appear under
 * any chip, and the retailer would have no way to tell.
 */
export const resolveProductCategory = async (value: unknown): Promise<ICategory | null> => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;

  const query = mongoose.Types.ObjectId.isValid(raw)
    ? { _id: new mongoose.Types.ObjectId(raw) }
    : { slug: toSlug(raw) };

  const category = await CategoryModel.findOne(query).lean<ICategory>();

  if (!category) {
    throw new AppError(StatusCodes.BAD_REQUEST, `Unknown category "${raw}".`);
  }
  if (!category.isActive) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      `The category "${category.name}" is no longer available.`
    );
  }

  return category;
};

/**
 * Build the product filter for a category chip.
 *
 * Returns `null` when the value means "everything", so callers can skip filtering entirely.
 * Matching goes through the category so that products saved before categories existed still
 * answer, via the category's `legacyType`.
 */
export const categoryFilterFor = async (
  value: unknown
): Promise<{ category: ICategory; match: Record<string, unknown> } | null> => {
  const raw = String(value ?? '').trim();
  if (!raw || raw.toLowerCase() === 'all') return null;

  const query = mongoose.Types.ObjectId.isValid(raw)
    ? { _id: new mongoose.Types.ObjectId(raw) }
    : { slug: toSlug(raw) };

  const category = await CategoryModel.findOne(query).lean<ICategory>();

  if (!category) {
    throw new AppError(StatusCodes.BAD_REQUEST, `Unknown category "${raw}".`);
  }

  return { category, match: categoryProductMatch(category) };
};

export default { resolveProductCategory, categoryFilterFor };
