import { StatusCodes } from "http-status-codes";
import AppError from "../../errors/AppError";

/** The values the Product schema accepts for sneakerAttributes.condition. */
export const PRODUCT_CONDITIONS = ["New", "Used", "Deadstock"] as const;

/**
 * Normalise what the add/edit product forms send.
 *
 * - `sneakerAttributes` sent as a JSON *string* (a plain multipart field) used to be read as
 *   an object, so colorway/condition were silently dropped and saved as "" / "New".
 * - condition is matched case-insensitively ("used" -> "Used"); anything else is a 400 that
 *   names the allowed values, instead of a bare Mongoose "Validation Error".
 *
 * Returns only the attributes that were actually sent.
 */
export const readSneakerAttributes = (payload: Record<string, any>) => {
  let nested = payload.sneakerAttributes;
  if (typeof nested === "string") {
    try {
      nested = nested.trim() ? JSON.parse(nested) : {};
    } catch {
      throw new AppError(StatusCodes.BAD_REQUEST, "`sneakerAttributes` must be valid JSON.");
    }
  }
  nested = nested && typeof nested === "object" ? nested : {};

  const colorway = payload.colorway ?? nested.colorway;
  const rawCondition = payload.condition ?? nested.condition;

  let condition: string | undefined;
  if (rawCondition !== undefined && rawCondition !== null && String(rawCondition).trim() !== "") {
    condition = PRODUCT_CONDITIONS.find(
      (c) => c.toLowerCase() === String(rawCondition).trim().toLowerCase()
    );
    if (!condition) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `condition must be one of: ${PRODUCT_CONDITIONS.join(", ")}.`
      );
    }
  }

  return {
    colorway: colorway === undefined || colorway === null ? undefined : String(colorway).trim(),
    condition,
  };
};

/**
 * Buyer screens read `condition` / `colorway` at the top level of a product; the document
 * keeps them under `sneakerAttributes`. Expose both, so neither shape reads null.
 */
export const withFlatAttributes = <T extends Record<string, any>>(product: T) => {
  const attrs = product?.sneakerAttributes;
  if (!attrs) return product;
  return {
    ...product,
    condition: product.condition ?? attrs.condition ?? null,
    colorway: product.colorway ?? attrs.colorway ?? "",
  };
};
