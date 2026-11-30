import mongoose from "mongoose";
import ApiError from "../../../../error/ApiError";
import NotificationService from "../../../../helper/notification";
import { ENUM_NOTIFICATION_TYPE, ENUM_USER_Type } from "../../../../utilities/enum";
import DropModel, { DropReminderModel } from "../Drop.model";

const DUE_BATCH_SIZE = 500;

export class DropReminderSubService {
  /** Create or move a buyer's reminder. Without remindAt the reminder fires at the drop's release time. */
  static async setReminder(buyerId: string, dropId: string, remindAt?: string) {
    const drop = (await DropModel.findOne({ _id: dropId, approvalStatus: "Approved" })
      .select("realeaseDate")
      .lean()) as { realeaseDate: Date } | null;
    if (!drop) {
      throw new ApiError(404, "Drop not found or not approved.");
    }

    const releaseAt = new Date(drop.realeaseDate);
    const now = new Date();
    if (releaseAt <= now) {
      throw new ApiError(400, "This drop has already been released.");
    }

    const reminderTime = remindAt ? new Date(remindAt) : releaseAt;
    if (reminderTime <= now) {
      throw new ApiError(400, "Reminder time must be in the future.");
    }
    if (reminderTime > releaseAt) {
      throw new ApiError(400, "Reminder time must be on or before the drop's release date.");
    }

    const dropObjectId = new mongoose.Types.ObjectId(dropId);
    const buyerObjectId = new mongoose.Types.ObjectId(buyerId);
    await DropReminderModel.updateOne(
      { dropId: dropObjectId, buyerId: buyerObjectId },
      {
        $set: { remindAt: reminderTime, notifiedAt: null },
        $setOnInsert: { dropId: dropObjectId, buyerId: buyerObjectId },
      },
      { upsert: true }
    );

    return { dropId, remindAt: reminderTime, releaseDate: releaseAt };
  }

  static async removeReminder(buyerId: string, dropId: string) {
    await DropReminderModel.deleteOne({
      dropId: new mongoose.Types.ObjectId(dropId),
      buyerId: new mongoose.Types.ObjectId(buyerId),
    });
    return { dropId, removed: true };
  }

  /** Cron: notify buyers whose reminder time has passed. Each reminder is claimed before sending, so it fires once. */
  static async sendDueReminders() {
    const now = new Date();
    const due = await DropReminderModel.find({ notifiedAt: null, remindAt: { $ne: null, $lte: now } })
      .select("_id dropId buyerId")
      .limit(DUE_BATCH_SIZE)
      .lean<{ _id: mongoose.Types.ObjectId; dropId: mongoose.Types.ObjectId; buyerId: mongoose.Types.ObjectId }[]>();
    if (!due.length) return { sent: 0 };

    const drops = await DropModel.find({ _id: { $in: due.map((r) => r.dropId) } })
      .select("name realeaseDate")
      .lean<{ _id: mongoose.Types.ObjectId; name: string; realeaseDate: Date }[]>();
    const dropById = new Map(drops.map((d) => [String(d._id), d]));

    let sent = 0;
    for (const reminder of due) {
      const claimed = await DropReminderModel.updateOne(
        { _id: reminder._id, notifiedAt: null },
        { $set: { notifiedAt: now } }
      );
      if (!claimed.modifiedCount) continue;

      const drop = dropById.get(String(reminder.dropId));
      if (!drop) continue;

      try {
        await NotificationService.createNotification({
          toId: String(reminder.buyerId),
          toModel: ENUM_USER_Type.BUYER,
          title: `Drop reminder: ${drop.name}`,
          description: `${drop.name} drops on ${new Date(drop.realeaseDate).toUTCString()}.`,
          type: ENUM_NOTIFICATION_TYPE.DROP_REMINDER,
          referenceId: String(drop._id),
          referenceModel: "Drop",
        });
        sent++;
      } catch (err) {
        await DropReminderModel.updateOne({ _id: reminder._id }, { $set: { notifiedAt: null } });
        console.error("[DROP REMINDER] notification failed, will retry:", err);
      }
    }
    return { sent };
  }
}
