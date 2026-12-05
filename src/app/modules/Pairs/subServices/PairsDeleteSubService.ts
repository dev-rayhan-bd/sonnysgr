import { Types } from "mongoose";
import { StatusCodes } from "http-status-codes";
import { PairRequestModel, PairsModel } from "../Pairs.model";
import { IJwtPayload } from "../../../../interface/jwt.interface";
import AppError from "../../../errors/AppError";
import { deleteFromCloud } from "../../../../helper/cloudStorage";
import { ENUM_PAIR_REQUEST_STATUS } from "../../../../utilities/enum";

/** Requests that still need this listing: a store is waiting on them or a deal is agreed. */
const OPEN_REQUEST_STATUSES = [
  ENUM_PAIR_REQUEST_STATUS.PENDING,
  ENUM_PAIR_REQUEST_STATUS.COUNTER,
  ENUM_PAIR_REQUEST_STATUS.ACCEPTED,
];

/** Sub-Service: a reseller removing one of their own B2B pair listings. */
export class PairsDeleteSubService {
  static async deletePair(user: IJwtPayload, pairId: string) {
    if (!Types.ObjectId.isValid(pairId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Invalid pair id.");
    }

    const pairObjectId = new Types.ObjectId(pairId);
    const pair = await PairsModel.findOne({
      _id: pairObjectId,
      resellerId: new Types.ObjectId(user.profileId),
    })
      .select("_id images")
      .lean<{ _id: Types.ObjectId; images?: string[] } | null>();

    if (!pair) {
      throw new AppError(StatusCodes.NOT_FOUND, "Pair not found or access denied.");
    }

    // Deleting under an open request would leave the store with an offer on nothing
    const openRequests = await PairRequestModel.countDocuments({
      pairId: pairObjectId,
      status: { $in: OPEN_REQUEST_STATUSES },
    });
    if (openRequests > 0) {
      throw new AppError(
        StatusCodes.CONFLICT,
        `This pair has ${openRequests} open request(s). Reject or complete them before deleting it.`
      );
    }

    const deleted = await PairsModel.deleteOne({ _id: pairObjectId });
    if (!deleted.deletedCount) {
      throw new AppError(StatusCodes.NOT_FOUND, "Pair not found or already deleted.");
    }

    // After the delete commits: a failed image cleanup must not undo it
    for (const url of pair.images || []) {
      deleteFromCloud(url).catch((err) =>
        console.warn("[PAIRS] could not delete image:", (err as Error).message)
      );
    }

    return { _id: pair._id, deleted: true };
  }
}
