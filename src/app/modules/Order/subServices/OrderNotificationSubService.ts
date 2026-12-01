import mongoose from "mongoose";
import NotificationHelper from "../../../../helper/notification";
import { ENUM_NOTIFICATION_TYPE } from "../../../../utilities/enum";

type TId = mongoose.Types.ObjectId | string;

/** The slice of an order item these notifications read; avoids re-querying the order. */
interface IOrderItemLike {
  buyerId: TId;
  orderId: TId;
  productSnapshot?: { name?: string };
  pickupTime?: Date | null;
}

const money = (amount: number) => `$${amount.toFixed(2)}`;

const when = (date?: Date | null) =>
  date
    ? new Date(date).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

/** An item-level event names the pair; the buyer recognises that faster than an order number. */
const label = (item: IOrderItemLike) => item.productSnapshot?.name || "Your order";

/**
 * Buyer-facing notifications for the order lifecycle.
 *
 * Until this service existed the buyer was told only when an order was cancelled: payment
 * success, store acceptance, pickup readiness and completion all happened silently, so the
 * app had to poll to find out anything.
 *
 * Every method is fire-and-forget. A notification must never fail a payment, a fulfillment
 * step or a cron pass, so each swallows its own error after logging. Call them AFTER the
 * transaction commits: announcing a change that then rolls back is worse than staying quiet.
 */
export class OrderNotificationSubService {
  private static send(
    buyerId: TId,
    title: string,
    description: string,
    type: string,
    orderId: TId
  ) {
    NotificationHelper.createNotification({
      toId: String(buyerId),
      toModel: "Buyer",
      title,
      description,
      type,
      referenceId: String(orderId),
      referenceModel: "Order",
    }).catch((err) =>
      console.error(`[ORDER] buyer notification "${title}" failed:`, (err as Error).message)
    );
  }

  /** Stripe confirmed the charge: the buyer's first and most important signal. */
  static paymentConfirmed(
    order: { buyerId: TId; _id: TId; orderNumber?: string },
    isHold: boolean,
    holdingEndTime?: Date | null
  ) {
    const ref = order.orderNumber ? `Order ${order.orderNumber}` : "Your order";
    const deadline = when(holdingEndTime);

    this.send(
      order.buyerId,
      isHold ? "Hold confirmed" : "Payment successful",
      isHold
        ? `${ref}: your deposit is paid and the pair is reserved${
            deadline ? `. Collect it by ${deadline}` : ""
          }.`
        : `${ref} is paid. The store will confirm it shortly.`,
      ENUM_NOTIFICATION_TYPE.ORDER_CONFIRMED,
      order._id
    );
  }

  /** The store took the order on. */
  static accepted(item: IOrderItemLike) {
    this.send(
      item.buyerId,
      "Order accepted",
      `${label(item)} was accepted by the store. We'll let you know when it's ready.`,
      ENUM_NOTIFICATION_TYPE.ORDER_ACCEPTED,
      item.orderId
    );
  }

  /** Packed and waiting at the counter, with the store's pickup window attached. */
  static readyForPickup(item: IOrderItemLike) {
    const deadline = when(item.pickupTime);

    this.send(
      item.buyerId,
      "Ready for pickup",
      `${label(item)} is ready. Show your pickup code at the store${
        deadline ? ` before ${deadline}` : ""
      }.`,
      ENUM_NOTIFICATION_TYPE.ORDER_READY_FOR_PICKUP,
      item.orderId
    );
  }

  /** Handed over — manual completion, QR pickup, or an in-store hold settlement. */
  static completed(buyerId: TId, orderId: TId, orderNumber?: string) {
    const ref = orderNumber ? `Order ${orderNumber}` : "Your order";

    this.send(
      buyerId,
      "Order completed",
      `${ref} has been picked up. Thanks for shopping local!`,
      ENUM_NOTIFICATION_TYPE.ORDER_COMPLETED,
      orderId
    );
  }

  /** The store pulled out. The refund line matters most here, so it leads. */
  static cancelledByStore(item: IOrderItemLike, reason: string, refundAmount = 0) {
    this.send(
      item.buyerId,
      "Order cancelled by the store",
      `${label(item)} was cancelled. Reason: ${reason}.${
        refundAmount > 0 ? ` A refund of ${money(refundAmount)} is on its way.` : ""
      }`,
      ENUM_NOTIFICATION_TYPE.ORDER_CANCELLED,
      item.orderId
    );
  }

  /** The buyer's own cancellation: confirms it landed and what comes back. */
  static cancelledByBuyer(buyerId: TId, orderId: TId, reason?: string, refundAmount = 0) {
    this.send(
      buyerId,
      "Your order has been cancelled.",
      `${
        reason ? `Order cancelled. Reason: ${reason}.` : "Your order has been cancelled successfully."
      }${refundAmount > 0 ? ` A refund of ${money(refundAmount)} is on its way.` : ""}`,
      ENUM_NOTIFICATION_TYPE.ORDER_CANCELLED,
      orderId
    );
  }

  /** Hold window ran out. Say plainly that the deposit is gone — this is the costly one. */
  static holdExpired(buyerId: TId, orderId: TId, orderNumber?: string) {
    const ref = orderNumber ? `order ${orderNumber}` : "your order";

    this.send(
      buyerId,
      "Hold expired",
      `The pickup window for ${ref} has passed, so the pair went back on sale and the deposit was forfeited.`,
      ENUM_NOTIFICATION_TYPE.ORDER_CANCELLED,
      orderId
    );
  }
}

export default OrderNotificationSubService;
