import mongoose from 'mongoose';
import { StatusCodes } from 'http-status-codes';
import AppError from '../../../errors/AppError';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import { ENUM_PROMOTION_STATUS } from '../../../../utilities/enum';
import { deleteFromCloud } from '../../../../helper/cloudStorage';
import PromotionModel from '../Promotion.model';

/** Sub-Service: drafts a retailer no longer wants. */
export class PromotionDraftSubService {
  /**
   * Delete a Draft. Only drafts: once a promotion is scheduled, active or ended it has an
   * audience and analytics behind it, so those are ended instead of erased.
   */
  static async deleteDraft(userDetails: IJwtPayload, promotionId: string) {
    if (!mongoose.Types.ObjectId.isValid(promotionId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid promotion id.');
    }

    const filter = {
      _id: new mongoose.Types.ObjectId(promotionId),
      retailerID: new mongoose.Types.ObjectId(userDetails.profileId),
    };

    const promotion = await PromotionModel.findOne(filter)
      .select('status images')
      .lean<{ _id: mongoose.Types.ObjectId; status: string; images?: string[] } | null>();

    if (!promotion) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Promotion not found or access denied.');
    }
    if (promotion.status !== ENUM_PROMOTION_STATUS.DRAFT) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `Only a Draft can be deleted. This promotion is ${promotion.status}.`
      );
    }

    // Conditional on Draft, so a publish landing at the same moment is never deleted
    const deleted = await PromotionModel.deleteOne({ ...filter, status: ENUM_PROMOTION_STATUS.DRAFT });
    if (!deleted.deletedCount) {
      throw new AppError(StatusCodes.CONFLICT, 'This promotion was just published and can no longer be deleted.');
    }

    for (const url of promotion.images || []) {
      deleteFromCloud(url).catch((err) =>
        console.warn('[PROMOTION] could not delete draft image:', (err as Error).message)
      );
    }

    return { _id: promotion._id, deleted: true };
  }
}
