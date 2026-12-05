import { ENUM_ORDER_STATUS, ENUM_ORDER_TYPE } from "../../../utilities/enum";

/** What a Stripe Checkout session pays for. Sent as `metadata.paymentType`. */
export const ORDER_PAYMENT_TYPE = {
  ORDER: "ORDER",
  HOLD_DEPOSIT: "HOLD_DEPOSIT",
} as const;

export type TOrderPaymentType = (typeof ORDER_PAYMENT_TYPE)[keyof typeof ORDER_PAYMENT_TYPE];

/** Lifecycle of one OrderPayment record. */
export const ORDER_PAYMENT_STATUS = {
  PENDING: "PENDING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
  REFUNDED: "REFUNDED",
} as const;

export type TOrderPaymentStatus = (typeof ORDER_PAYMENT_STATUS)[keyof typeof ORDER_PAYMENT_STATUS];

/** Statuses where money was captured and part of it may still be refunded. */
export const CAPTURED_PAYMENT_STATUSES: TOrderPaymentStatus[] = [
  ORDER_PAYMENT_STATUS.SUCCESS,
  ORDER_PAYMENT_STATUS.PARTIALLY_REFUNDED,
];

export const REFUND_STATUS = {
  PENDING: "PENDING",
  SUCCEEDED: "SUCCEEDED",
  FAILED: "FAILED",
} as const;

export type TRefundStatus = (typeof REFUND_STATUS)[keyof typeof REFUND_STATUS];

export const REFUND_REASON = {
  BUYER_CANCELLED: "BUYER_CANCELLED",
  STORE_CANCELLED: "STORE_CANCELLED",
  LATE_PAYMENT: "LATE_PAYMENT",
  AMOUNT_MISMATCH: "AMOUNT_MISMATCH",
  DISPUTE_RESOLUTION: "DISPUTE_RESOLUTION",
  // A retailer approved the buyer's refund claim (Refund module)
  REFUND_CLAIM_APPROVED: "REFUND_CLAIM_APPROVED",
} as const;

/** A refund is given up (status FAILED, needs an admin) after this many Stripe attempts. */
export const MAX_REFUND_ATTEMPTS = 5;

/**
 * Stock stays reserved this long. Stripe rejects `expires_at` < 30 min after session creation
 * (measured on Stripe's clock), so one extra minute absorbs latency and clock skew.
 */
export const CHECKOUT_SESSION_TTL_MINUTES = 31;

/** The reconciliation job only touches sessions this long past their expiry (gives the webhook time). */
export const RECONCILE_GRACE_MINUTES = 5;

/** Stripe rejects card charges below $0.50. */
export const STRIPE_MIN_CHARGE_USD = 0.5;

/** Flat shipping/service charge the existing checkout already applied to every order. */
export const ORDER_SHIPPING_CHARGE = 13.95;

/**
 * Module 9 deposit rules (REQUIREMENTS 9.1, 9.5).
 * - Deposit = min(flat cap, percent of the hold total), never below Stripe's minimum.
 * - A buyer may choose to pay more (up to the full price), never less.
 * - No-show (hold expires) forfeits the deposit; a store cancellation always refunds it.
 * - `refundOnBuyerCancel`: whether a buyer who cancels before expiry gets the deposit back.
 */
export const HOLD_DEPOSIT_RULES = {
  flatCapUsd: 30,
  percentOfTotal: 0.2,
  refundOnBuyerCancel: true,
} as const;

/** Client-supplied Idempotency-Key records live this long. */
export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

/** USD dollars -> Stripe cents. */
export const toCents = (amount: number) => Math.round(amount * 100);

/** Round money to 2 decimals to avoid float drift in sums. */
export const roundMoney = (amount: number) => Math.round(amount * 100) / 100;

/**
 * Attach server-computed deposit & remaining balance fields to an order object so
 * hold details / status APIs survive app restarts without client-side memory.
 */
export const withHoldBalance = <
  T extends { orderType?: string; orderStatus?: string; totalAmount?: number; partialPayment?: number }
>(
  order: T
) => {
  // Stored values are "Hold" / "Holding" / "Completed"; upper-case literals never matched
  const isHold =
    order.orderType === ENUM_ORDER_TYPE.HOLD || order.orderStatus === ENUM_ORDER_STATUS.HOLDING;
  if (!isHold) return order;

  const depositPaid = roundMoney(order.partialPayment || 0);
  const remaining =
    order.orderStatus === ENUM_ORDER_STATUS.COMPLETED
      ? 0
      : roundMoney(Math.max(0, (order.totalAmount || 0) - depositPaid));

  return {
    ...order,
    depositPaid,
    remainingBalanceToPay: remaining,
    remainingBalanceAtCounter: remaining,
  };
};

export const PROMO_CODES: Record<string, { percent?: number; fixed?: number }> = {
  WELCOME10: { percent: 10 },
  GOSNKR20: { percent: 20 },
  FREEDROP: { fixed: 15 },
};

/** Discount for a promo code against a server-priced subtotal; null when the code is unknown. */
export const resolvePromoDiscount = (rawCode: string, subtotal: number) => {
  const code = rawCode.trim().toUpperCase();
  const promo = PROMO_CODES[code];
  if (!promo) return null;
  const discountAmount = promo.percent
    ? roundMoney((subtotal * promo.percent) / 100)
    : roundMoney(Math.min(promo.fixed ?? 0, subtotal));
  return { code, discountPercent: promo.percent ?? 0, discountAmount };
};
