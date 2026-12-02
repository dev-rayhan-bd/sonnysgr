import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import AppError from "../errors/AppError";

/**
 * Lets a multipart request carry its whole JSON body in one `data` field alongside the files:
 *
 *   promotion-image: <file>
 *   data: {"title":"Weekend Flash Sale","duration":48,"recipients":["All My Follower"]}
 *
 * The parsed object is merged into `req.body`, so everything downstream — the Zod schemas and
 * the services — keeps working unchanged and does not care which shape the client used.
 *
 * Flat form fields still work exactly as before, and may be mixed with `data`; a flat field
 * wins on conflict, since it is the more specific thing the client typed.
 *
 * Place it AFTER multer (which populates req.body for multipart) and BEFORE validateRequest.
 */
const parseFormData = () => (req: Request, _res: Response, next: NextFunction) => {
  const raw = (req.body as Record<string, unknown>)?.data;

  if (raw === undefined || raw === null || raw === "") return next();

  // Already an object: the client sent JSON, or another middleware parsed it
  if (typeof raw === "object") {
    req.body = { ...(raw as Record<string, unknown>), ...req.body };
    delete (req.body as Record<string, unknown>).data;
    return next();
  }

  if (typeof raw !== "string") return next();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "The `data` field must be valid JSON."
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError(
      StatusCodes.BAD_REQUEST,
      "The `data` field must be a JSON object."
    );
  }

  const { data: _ignored, ...flatFields } = req.body as Record<string, unknown>;
  req.body = { ...(parsed as Record<string, unknown>), ...flatFields };

  next();
};

export default parseFormData;
