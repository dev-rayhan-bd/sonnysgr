import mongoose from 'mongoose';
import AppError from '../../../errors/AppError';
import { StatusCodes } from 'http-status-codes';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import {
  ENUM_PROMOTION_DISCOUNT_KIND,
  ENUM_PROMOTION_SEND_METHOD,
  ENUM_PROMOTION_STATUS,
} from '../../../../utilities/enum';
import { IPromotion } from '../Promotion.interface';
import PromotionModel from '../Promotion.model';
import { uploadMultipleToCloud } from '../../../../helper/cloudStorage';
import { PromotionDispatchSubService } from './PromotionDispatchSubService';
import { resolveCategories } from '../../Category/Category.service';

/**
 * Sub-Service dedicated to Promotion Creation, Editing, and Cron State Management
 */
export class PromotionCommandSubService {
  /**
   * Cron job: Activate scheduled promotions whose start time has arrived
   */
  static async handleActivePromotion() {
    const now = new Date();

    // Collect the ids first: after the update they are indistinguishable from promotions
    // that were already active, and each one still has to be announced to its audience.
    const due = await PromotionModel.find({
      status: ENUM_PROMOTION_STATUS.SCHEDULED,
      startAt: { $lte: now },
    })
      .select('_id')
      .lean<{ _id: mongoose.Types.ObjectId }[]>();

    if (!due.length) return;

    await PromotionModel.updateMany(
      { _id: { $in: due.map((p) => p._id) }, status: ENUM_PROMOTION_STATUS.SCHEDULED },
      {
        $set: {
          status: ENUM_PROMOTION_STATUS.ACTIVE,
          isActive: true,
        },
      }
    );

    for (const promotion of due) {
      // dispatch() claims each promotion, so a slow run overlapping the next cron tick
      // cannot send the same promotion twice
      await PromotionDispatchSubService.dispatch(promotion._id).catch((err) =>
        console.error('[PROMOTION] scheduled dispatch failed:', err?.message)
      );
    }
  }

  /**
   * Cron job: Expire active promotions whose expiration time has arrived
   */
  static async handleExpiredPromotion() {
    const now = new Date();
    await PromotionModel.updateMany(
      {
        status: ENUM_PROMOTION_STATUS.ACTIVE,
        expiresAt: { $lte: now },
      },
      {
        $set: {
          status: ENUM_PROMOTION_STATUS.EXPIRED,
          isActive: false,
        },
      }
    );
  }

  /**
   * Normalise the discount and the product targeting the app sends.
   *
   * The validation layer already parsed these out of the multipart body; here they are
   * shaped into what the schema stores, including the human label a buyer reads in the
   * notification ("20% off", "$15 off") when the store did not write one itself.
   */
  private static applyDiscountAndTargeting(payload: Partial<IPromotion> & Record<string, any>) {
    const raw = payload.discount as any;

    if (raw && raw.kind) {
      const value = Number(raw.value) || 0;
      const label =
        String(raw.label || '').trim() ||
        (raw.kind === ENUM_PROMOTION_DISCOUNT_KIND.PERCENT
          ? `${value}% off`
          : raw.kind === ENUM_PROMOTION_DISCOUNT_KIND.AMOUNT
            ? `$${value} off`
            : '');

      payload.discount = { kind: raw.kind, value, label };
    } else {
      payload.discount = null;
    }

    const toList = (value: unknown): string[] => {
      if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
      if (typeof value === 'string') {
        return value
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
      }
      return [];
    };

    payload.targeting = {
      keywords: toList(payload.keywords),
      categoryIds: [],
      categories: toList(payload.categories),
    };

    delete payload.keywords;
    delete payload.categories;
  }

  /**
   * Turn the category picker's values into real categories.
   *
   * Ids and names are both accepted, and both the ids and their names are stored: the ids are
   * what matching uses, the names keep the document readable and keep older clients working.
   * An unknown category is a 400 rather than an offer that silently covers nothing.
   */
  private static async applyCategoryTargeting(
    payload: Partial<IPromotion> & Record<string, any>,
    rawCategories: unknown
  ) {
    const list = Array.isArray(rawCategories)
      ? rawCategories
      : String(rawCategories ?? '')
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);

    if (!list.length) return;

    const categories = await resolveCategories(list);

    if (categories.length !== new Set(list.map(String)).size) {
      const found = new Set(categories.flatMap((c) => [String(c._id), c.slug, c.name.toLowerCase()]));
      const missing = list.filter(
        (value) => !found.has(String(value)) && !found.has(String(value).toLowerCase())
      );
      if (missing.length) {
        throw new AppError(
          StatusCodes.BAD_REQUEST,
          `Unknown categor${missing.length > 1 ? 'ies' : 'y'}: ${missing.join(', ')}.`
        );
      }
    }

    payload.targeting = {
      keywords: payload.targeting?.keywords || [],
      categoryIds: categories.map((c) => c._id!),
      categories: categories.map((c) => c.name),
    };
  }

  /**
   * Keep `recipients` (the multi-select the app sends) and `recepient` (the original single
   * field, still required by the schema and read by older promotions) in step with each other.
   */
  private static normaliseRecipients(payload: Partial<IPromotion> & Record<string, any>) {
    const many: string[] = Array.isArray(payload.recipients)
      ? payload.recipients.filter(Boolean)
      : payload.recepient
        ? [payload.recepient]
        : [];

    const unique = [...new Set(many)];
    payload.recipients = unique;
    // The first ticked audience stands in for the legacy field so the document stays valid
    payload.recepient = payload.recepient || unique[0];
  }

  /**
   * Save draft promotion.
   * Unscheduled drafts leave startAt/expiresAt as null until published.
   */
  private static async saveDraftPromotion(payload: IPromotion) {
    // Only an explicit start time fixes the window. The wizard always sends `endAt`, and that
    // alone used to resolve the start to "now", so every draft got a startAt at creation.
    const hasStart = Boolean(payload.scheduledAt || payload.startAt);
    let startAt: Date | null = null;
    let expiresAt: Date | null = null;
    let duration = Number(payload.duration) || 24;

    if (hasStart) {
      const resolved = this.resolveWindow(payload, new Date());
      startAt = resolved.startAt;
      expiresAt = resolved.expiresAt;
      duration = resolved.duration;
    } else {
      // Keep only the length the retailer picked; publishing turns it into a real window
      if ((payload as any).endAt) {
        duration = this.resolveWindow(payload, new Date()).duration;
      }
      delete (payload as any).endAt;
    }

    const promotion = await PromotionModel.create({
      ...payload,
      scheduledAt: payload.scheduledAt || null,
      startAt,
      expiresAt,
      duration,
      status: ENUM_PROMOTION_STATUS.DRAFT,
      isActive: false,
    });

    if (!promotion) {
      throw new AppError(StatusCodes.INTERNAL_SERVER_ERROR, 'Failed to save promotion draft.');
    }
    return promotion;
  }

  /**
   * Schedule promotion for a future time
   */
  /**
   * Work out when a promotion runs from whichever pair of values the client sent.
   *
   * The wizard shows "Starts Immediately — Ends Fri, Dec 4, 9:31 AM", so an end *date* is the
   * natural thing for it to send; `duration` in hours is the older shape. Accept both and
   * always store the resolved `startAt` / `expiresAt` / `duration` together, so nothing
   * downstream has to re-derive them.
   */
  private static resolveWindow(payload: Partial<IPromotion> & Record<string, any>, from: Date) {
    const rawStart = payload.scheduledAt || payload.startAt;
    const startAt = rawStart ? new Date(rawStart) : from;
    if (Number.isNaN(startAt.getTime())) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt must be a valid date.');
    }

    let expiresAt: Date;
    if (payload.endAt) {
      expiresAt = new Date(payload.endAt);
      if (Number.isNaN(expiresAt.getTime())) {
        throw new AppError(StatusCodes.BAD_REQUEST, 'endAt must be a valid date.');
      }
    } else {
      const durationHours = Number(payload.duration) || 24;
      expiresAt = new Date(startAt.getTime() + durationHours * 60 * 60 * 1000);
    }

    if (expiresAt.getTime() <= startAt.getTime()) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'The promotion must end after it starts.');
    }

    // Keep `duration` truthful even when the client sent an end date instead
    const durationHours = Math.max(
      1,
      Math.round((expiresAt.getTime() - startAt.getTime()) / (60 * 60 * 1000))
    );

    delete payload.endAt;
    return { startAt, expiresAt, duration: durationHours };
  }

  private static async schedulePromotion(payload: IPromotion) {
    const { startAt, expiresAt, duration } = this.resolveWindow(payload, new Date());

    const promotion = await PromotionModel.create({
      ...payload,
      scheduledAt: startAt,
      startAt,
      expiresAt,
      duration,
      status: ENUM_PROMOTION_STATUS.SCHEDULED,
      isActive: false,
    });

    return promotion;
  }

  /**
   * Send promotion immediately
   */
  private static async sendNowPromotion(payload: IPromotion) {
    const now = new Date();
    // "Send now" starts immediately whatever start date was typed; only the end matters
    const { expiresAt, duration } = this.resolveWindow(
      { ...payload, scheduledAt: undefined, startAt: undefined } as any,
      now
    );

    const promotion = await PromotionModel.create({
      ...payload,
      startAt: now,
      expiresAt,
      duration,
      status: ENUM_PROMOTION_STATUS.ACTIVE,
      isActive: true,
    });

    // "Send Now" has to actually send. Awaited so the response carries the real reach
    // the retailer sees on the confirmation screen.
    const result = await PromotionDispatchSubService.dispatch(promotion._id).catch((err) => {
      console.error('[PROMOTION] immediate dispatch failed:', err?.message);
      return { reach: 0 };
    });

    return { ...promotion.toObject(), reach: result.reach };
  }

  /**
   * Create new promotion with banner image upload (Cloudinary + AWS S3 auto-switch)
   */
  static async createNewPromotion(
    userDetails: IJwtPayload,
    files: Express.Multer.File[] | undefined,
    payload: Partial<IPromotion>
  ) {
    const { profileId } = userDetails;
    payload.retailerID = new mongoose.Types.ObjectId(profileId) as any;

    // Handle Cloudinary / S3 Multi-Image Upload (500MB limit safe)
    if (files && files.length > 0) {
      const uploadedMedia = await uploadMultipleToCloud(files, 'promotions');
      payload.images = uploadedMedia.map((m) => m.url);
    }

    const rawCategories = (payload as Record<string, any>).categories;
    this.applyDiscountAndTargeting(payload);
    await this.applyCategoryTargeting(payload, rawCategories);
    this.normaliseRecipients(payload);

    switch (payload.sendMethod) {
      case ENUM_PROMOTION_SEND_METHOD.SEND_NOW:
        return await this.sendNowPromotion(payload as IPromotion);

      case ENUM_PROMOTION_SEND_METHOD.SCHEDULED:
        return await this.schedulePromotion(payload as IPromotion);

      case ENUM_PROMOTION_SEND_METHOD.SAVE_DRAFT:
        return await this.saveDraftPromotion(payload as IPromotion);

      default:
        return await this.sendNowPromotion(payload as IPromotion);
    }
  }

  /**
   * Edit a promotion that has not gone out yet (Draft or Scheduled).
   * Only content fields are editable; status/isActive/startAt/expiresAt are derived, never taken
   * from the request (the old version spread the raw body into $set).
   */
  static async editPromotion(
    userDetails: IJwtPayload,
    files: Express.Multer.File[] | undefined,
    promotionId: string,
    payload: Partial<IPromotion>
  ) {
    const { profileId } = userDetails;
    const promotion = await PromotionModel.findOne({ _id: promotionId, retailerID: profileId }).lean<IPromotion>();
    if (!promotion) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Promotion not found or access denied.');
    }

    const editable = [ENUM_PROMOTION_STATUS.DRAFT, ENUM_PROMOTION_STATUS.SCHEDULED];
    if (!editable.includes(promotion.status as string)) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `A promotion that is ${promotion.status} has already been sent and can no longer be edited.`
      );
    }

    const set: Record<string, unknown> = {};
    for (const key of ['title', 'content', 'type'] as const) {
      if (payload[key] !== undefined) set[key] = payload[key];
    }
    if (payload.recipients !== undefined || payload.recepient !== undefined) {
      const stagedRecipients: Partial<IPromotion> & Record<string, any> = {
        recipients: payload.recipients,
        recepient: payload.recepient,
      };
      this.normaliseRecipients(stagedRecipients);
      set.recipients = stagedRecipients.recipients;
      if (stagedRecipients.recepient) {
        set.recepient = stagedRecipients.recepient;
      }
    }
    if (payload.duration !== undefined) set.duration = Number(payload.duration);

    // The offer and the product targeting are editable while the promotion has not gone out
    const raw = payload as Record<string, any>;
    if (raw.discount !== undefined || raw.keywords !== undefined || raw.categories !== undefined) {
      const staged: Record<string, any> = {
        discount: raw.discount !== undefined ? raw.discount : promotion.discount,
        keywords: raw.keywords !== undefined ? raw.keywords : promotion.targeting?.keywords,
        categories: raw.categories !== undefined ? raw.categories : promotion.targeting?.categories,
      };
      this.applyDiscountAndTargeting(staged);
      if (raw.categories !== undefined) {
        await this.applyCategoryTargeting(staged, raw.categories);
      } else {
        staged.targeting.categoryIds = promotion.targeting?.categoryIds || [];
      }
      set.discount = staged.discount;
      set.targeting = staged.targeting;
    }

    // A scheduled promotion's window follows its (possibly new) start time and duration
    if (promotion.status === ENUM_PROMOTION_STATUS.SCHEDULED && (payload.scheduledAt || payload.duration !== undefined)) {
      const startAt = payload.scheduledAt ? new Date(payload.scheduledAt) : new Date(promotion.startAt as Date);
      if (startAt.getTime() <= Date.now()) {
        throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt must be in the future.');
      }
      const hours = Number(set.duration ?? promotion.duration) || 24;
      Object.assign(set, {
        scheduledAt: startAt,
        startAt,
        expiresAt: new Date(startAt.getTime() + hours * 60 * 60 * 1000),
      });
    } else if (payload.scheduledAt) {
      set.scheduledAt = new Date(payload.scheduledAt);
    }

    if (files && files.length > 0) {
      const uploadedMedia = await uploadMultipleToCloud(files, 'promotions');
      set.images = uploadedMedia.map((m) => m.url);
    }

    if (Object.keys(set).length === 0) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Nothing to update.');
    }

    // Status in the filter: a cron activation between read and write makes this a 409, not a silent edit
    const updatedPromotion = await PromotionModel.findOneAndUpdate(
      { _id: promotionId, retailerID: profileId, status: promotion.status },
      { $set: set },
      { new: true, runValidators: true }
    );
    if (!updatedPromotion) {
      throw new AppError(StatusCodes.CONFLICT, 'Promotion status changed while editing. Refresh and try again.');
    }

    return updatedPromotion;
  }

  /**
   * Send a saved draft, now or at a chosen time.
   *
   * Creating a draft and editing it were both possible, but there was no way to then send it:
   * the only path to Active was creating a brand new promotion. This closes that loop.
   */
  static async publishPromotion(
    userDetails: IJwtPayload,
    promotionId: string,
    payload: { sendMethod?: string; scheduledAt?: Date | string; endAt?: Date | string; duration?: number }
  ) {
    const { profileId } = userDetails;

    const promotion = await PromotionModel.findOne({
      _id: promotionId,
      retailerID: profileId,
    }).lean<IPromotion>();

    if (!promotion) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Promotion not found or access denied.');
    }

    if (promotion.status !== ENUM_PROMOTION_STATUS.DRAFT) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `Only a Draft can be published. This promotion is ${promotion.status}.`
      );
    }

    const schedule = payload.sendMethod === ENUM_PROMOTION_SEND_METHOD.SCHEDULED;
    if (schedule && !payload.scheduledAt) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'scheduledAt is required to schedule a draft.');
    }

    const now = new Date();
    // The draft's own window is the fallback, but it was written when the draft was saved,
    // so a "send now" recomputes from this moment rather than reusing a stale start.
    const window = this.resolveWindow(
      {
        scheduledAt: schedule ? payload.scheduledAt : undefined,
        endAt: payload.endAt,
        duration: payload.duration ?? promotion.duration,
      } as any,
      now
    );

    // Conditional on Draft so two taps cannot publish (and dispatch) the same promotion twice
    const published = await PromotionModel.findOneAndUpdate(
      { _id: promotionId, retailerID: profileId, status: ENUM_PROMOTION_STATUS.DRAFT },
      {
        $set: {
          sendMethod: schedule
            ? ENUM_PROMOTION_SEND_METHOD.SCHEDULED
            : ENUM_PROMOTION_SEND_METHOD.SEND_NOW,
          scheduledAt: schedule ? window.startAt : null,
          startAt: window.startAt,
          expiresAt: window.expiresAt,
          duration: window.duration,
          status: schedule ? ENUM_PROMOTION_STATUS.SCHEDULED : ENUM_PROMOTION_STATUS.ACTIVE,
          isActive: !schedule,
        },
      },
      { new: true }
    );

    if (!published) {
      throw new AppError(StatusCodes.CONFLICT, 'This promotion was already published.');
    }

    if (schedule) return published;

    const result = await PromotionDispatchSubService.dispatch(published._id).catch((err) => {
      console.error('[PROMOTION] publish dispatch failed:', err?.message);
      return { reach: 0 };
    });

    return { ...published.toObject(), reach: result.reach };
  }

  /**
   * Manually end an active promotion before its scheduled expiry.
   * Only the owning retailer can call this, and only while the promotion is Active.
   */
  static async endPromotion(userDetails: IJwtPayload, promotionId: string) {
    const { profileId } = userDetails;

    const promotion = await PromotionModel.findOne({ _id: promotionId, retailerID: profileId }).lean<IPromotion>();
    if (!promotion) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Promotion not found or access denied.');
    }

    if (promotion.status !== ENUM_PROMOTION_STATUS.ACTIVE) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `Only an Active promotion can be ended. Current status: ${promotion.status}.`
      );
    }

    const updated = await PromotionModel.findByIdAndUpdate(
      promotionId,
      { $set: { status: ENUM_PROMOTION_STATUS.ENDED, isActive: false, expiresAt: new Date() } },
      { new: true }
    );

    return updated;
  }
}
