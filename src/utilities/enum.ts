// import { CANCELLED } from "dns"

export const ENUM_USER_Type = {
  BUYER: "Buyer",
  RETAILER: "Retailer",
  RESELLER: "Reseller",
};

export const ENUM_AUTH_PROVIDER_TYPE = {
  EMAIL: "email",
  GOOGLE: "google",
  APPLE: "apple",
};

export const ENUM_GENDER_TYPE = {
  MEN: "Men",
  WOMEN: "Women",
  KIDS: "Kids",
};

export const ENUM_ORDER_TYPE = {
  BUY_NOW: "Buy Now",
  HOLD: "Hold",
};

export const ENUM_PRODUCT_TYPE = {
  // SNEAKERS: "Sneaker",
  SHOES: "Shoes",
  CLOTHING: "Clothing",
  // The app has always shown an Accessories chip; without this value no product could ever
  // be filed under it, so the chip returned an empty grid no matter what the store listed.
  ACCESSORIES: "Accessories",
};

export const ENUM_SUBSCRIPTION_TYPE = {
  SOLO: "Solo",
  COUPLE: "Couple",
};

export const ENUM_ORDER_STATUS = {
  // Order created, Stripe checkout not paid yet: hidden from retailer stages, stock reserved
  PENDING_PAYMENT: "Pending Payment",
  HOLDING: "Holding",
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  READY_FOR_PICKUP: "Ready for Pickup",
  ON_THE_WAY: "On the Way",
  REJECTED: "Rejected",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  PROCESSING: "Processing",
  PARTIALLY_DELIVERED: "Partially_delivered",
};

export const ENUM_ORDER_ITEM_STATUS = {
  PENDING_PAYMENT: "Pending Payment",
  HOLDING: "Holding",
  PLACED: "Placed",
  SHIPPED: "Shipped",
  ACCEPTED: "Accepted",
  READY_FOR_PICKUP: "Ready for Pickup",
  ON_THE_WAY: "On the Way",
  DELIVERED: "Delivered",
  REJECTED: "Rejected",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  PROCESSING: "Processing",
};

export const ENUM_SELLER_SPLIT_ORDER_STATUS = {
  PLACED: "Placed",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
};

export const ENUM_CART_STATUS = {
  ACTIVE: "Active",
  ORDERED: "Ordered",
  REMOVED: "Removed",
};

export const ENUM_PAYMENT_STATUS = {
  PENDING: "Pending",
  PARTIALLY_PAID: "Partially Paid",
  PAID: "Paid",
  FAILED: "Failed",
  // An order cancelled before it was ever paid: nothing was attempted, so nothing failed
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

export const ENUM_PAYMENT_METHOD = {
  STRIPE: "Stripe",
  PAYPAL: "PayPal",
  CREDIT_CARD: "Credit Card",
};

export const ENUM_NOTIFICATION_TYPE = {
  NEW_ORDER: "NEW_ORDER",
  ORDER_ACCEPTED: "ORDER_ACCEPTED",
  ORDER_READY_FOR_PICKUP: "ORDER_READY_FOR_PICKUP",
  ORDER_ON_THE_WAY: "ORDER_ON_THE_WAY",
  ORDER_COMPLETED: "ORDER_COMPLETED",
  ORDER_CONFIRMED: "ORDER_CONFIRMED",
  ORDER_REJECTED: "ORDER_REJECTED",
  ORDER_CANCELLED: "ORDER_CANCELLED",
  PAYMENT_RECEIVED: "PAYMENT_RECEIVED",
  PAYMENT_COMPLETED: "PAYMENT_COMPLETED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  NEW_PAIR_REQUEST: "NEW_PAIR_REQUEST",
  MADE_COUNTER_OFFER: "MADE_COUNTER-OFFER",
  DEAL_CONFIRMED: "DEAL_CONFIRMED",
  VIEWED_INVENTORY: "VIEWED_INVENTORY",
  ACCEPTED_PAIR_REQUEST: "ACCEPTED_PAIR_REQUEST",
  REJECTED_PAIR_REQUEST: "REJECTED_PAIR_REQUEST",
  STARTED_CONVERSATION: "STARTED_CONVERSATION",
  COUNTER_OFFER: "COUNTER_OFFER",
  SENT_MESSAGE: "SENT_MESSAGE",
  CANCELLED_PAIR_REQUEST: "CANCELLED_PAIR_REQUEST",
  ADMIN_MESSAGE: "ADMIN_MESSAGE",
  ACCOUNT_APPROVAL: "ACCOUNT_APPROVAL",
  STORE_REVIEW_UPDATE: "STORE_REVIEW_UPDATE",
  DROP_REVIEW_UPDATE: "DROP_REVIEW_UPDATE",
  DROP_REMINDER: "DROP_REMINDER",
  RESTOCK_ALERT: "RESTOCK_ALERT",
  PRICE_DROP: "PRICE_DROP",
  // Store marketing broadcasts (Module 17.4)
  PROMOTION_FLASH_SALE: "PROMOTION_FLASH_SALE",
  PROMOTION_NEW_ARRIVAL: "PROMOTION_NEW_ARRIVAL",
  PROMOTION_EXCLUSIVE_DROP: "PROMOTION_EXCLUSIVE_DROP",
  PROMOTION_ANNOUNCEMENT: "PROMOTION_ANNOUNCEMENT",
  REFUND_APPROVED: "REFUND_APPROVED",
  REFUND_REJECTED: "REFUND_REJECTED",
  DISPUTE_RESOLVED: "DISPUTE_RESOLVED",
  NEW_SUPPORT_TICKET: "NEW_SUPPORT_TICKET",
  NEW_DISPUTE: "NEW_DISPUTE",
  NEW_REPORT: "NEW_REPORT",
};

export const ENUM_PRODUCT_AVAILABILITY = {
  ACTIVE: "Active",
  ON_HOLD: "On Hold",
  SOLD_OUT: "Sold Out",
  COMING_SOON: "Coming Soon",
  IN_STOCK: "In Stock",
  LOW_STOCK: "Low Stock",
};

export const ENUM_PROMOTION_TYPE = {
  FLASH_SALE: "Flash Sale",
  NEW_ARRIVALS: "New Arrival",
  RESTOCK_ALERT: "Restock Alert",
  EXCLUSIVE_DROP: "Exclusive Drop",
  GENERAL_ANNOUNCEMENT: "General Announcement",
};
export const ENUM_PROMOTION_RECEIVER_TYPE = {
  ALL_MY_FOLLOWERS: "All My Follower",
  NEARBY_CUSTOMERS: "Nearby Customer",
  MY_SIZE_AUDIENCE: "My Size Audience",
};

export const ENUM_PROMOTION_SEND_METHOD = {
  SEND_NOW: "Send Now",
  SCHEDULED: "Scheduled",
  SAVE_DRAFT: "Save Draft",
};

// REQUIREMENTS 17.2 discount schedules: "% off", "$ off" and store-written terms
export const ENUM_PROMOTION_DISCOUNT_KIND = {
  PERCENT: "PERCENT",
  AMOUNT: "AMOUNT",
  CUSTOM: "CUSTOM",
};

export const ENUM_PROMOTION_STATUS = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  ACTIVE: "Active",
  EXPIRED: "Expired",
  FAILED: "Failed",
  ENDED: "Ended",
};

export const ENUM_PAIR_REQUEST_STATUS = {
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  PENDING: "Pending",
  COUNTER: "Counter",
  DECLINE: "Decline",
  COMPLETED: "Completed",
  DELIVEREd: "Delivered",
  CANCELLED: "Cancelled",
};

export const ENUM_OLD_PAIR_CONTITION = {
  DEADSTOCK: "Deadstock",
  NEAR_DEADSTOCK: "Near Deadstock",
  VERY_GOOD: "Very Good",
  GOOD: "Good",
};

export const ENUM_OLD_PAIR_STATUS = {
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  PENDING: "Pending",
  COUNTER: "Counter",
  DECLINE: "Decline",
  COMPLETED: "Completed",
  DELIVEREd: "Delivered",
};
