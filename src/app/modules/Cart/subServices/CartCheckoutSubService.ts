import mongoose from "mongoose";
import AppError from "../../../errors/AppError";
import { StatusCodes } from "http-status-codes";
import { IJwtPayload } from "../../../../interface/jwt.interface";
import { ENUM_CART_STATUS } from "../../../../utilities/enum";
import CartModel from "../Cart.model";
import { TCheckoutCartPayload } from "../Cart.interface";
import OrderPaymentFacadeService from "../../OrderPayment/OrderPaymentFacadeService";
import { IPlaceOrderPayload } from "../../OrderPayment/OrderPayment.interface";
import { resolvePromoDiscount, roundMoney } from "../../OrderPayment/OrderPayment.constant";
import { CartQuerySubService } from "./CartQuerySubService";

/**
 * Sub-Service dedicated to Promo Application & Multi-Vendor Cart Checkout
 * Orchestrates atomic transactions, inventory deduction, and pickup verification codes
 */
export class CartCheckoutSubService {
  /**
   * Apply promotional voucher / discount code
   */
  static async applyPromoCode(
    userDetails: IJwtPayload,
    promoCode: string,
    retailerId?: string
  ) {
    const { profileId } = userDetails;

    if (!promoCode || !promoCode.trim()) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Promo code is required.");
    }

    const code = promoCode.trim().toUpperCase();

    // The live cart total (today's prices, store offers applied): the figure checkout
    // applies the code to, so the quote here matches the charge
    const cart = await CartQuerySubService.getMyCart(profileId);

    if (!cart.cartItems.length) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Your cart is empty.");
    }

    const subtotal = cart.summary.subtotal;

    const promo = resolvePromoDiscount(code, subtotal);
    if (!promo) {
      throw new AppError(StatusCodes.BAD_REQUEST, `Invalid or expired promo code: ${code}`);
    }
    const { discountPercent, discountAmount } = promo;
    const discountedTotal = roundMoney(Math.max(0, subtotal - discountAmount));

    return {
      promoCode: code,
      discountPercent,
      discountAmount,
      originalSubtotal: subtotal,
      discountedTotal,
    };
  }

  /**
   * Cart checkout = Stripe checkout of the buyer's active cart lines.
   * This used to create an order marked PAID without taking any payment; it now goes through
   * the same flow as POST /order-payment/place-order (Pending Payment until Stripe confirms,
   * database prices, stock reserved, cart lines marked ordered only after payment).
   */
  static async checkoutCart(userDetails: IJwtPayload, payload: TCheckoutCartPayload) {
    const { profileId } = userDetails;

    const cartItems = await CartModel.find({ buyerId: profileId, status: ENUM_CART_STATUS.ACTIVE })
      .select("productId selectedSize quantity")
      .lean<{ productId: mongoose.Types.ObjectId; selectedSize: string | number; quantity: number }[]>();
    if (!cartItems.length) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Cart is empty. Cannot proceed to checkout.");
    }

    const address = payload.shippingAddress;
    const hasAddress =
      payload.fulfillmentType !== "STORE_PICKUP" && !!address?.name && !!address?.phone && !!address?.address;

    return await OrderPaymentFacadeService.placeOrder(profileId, {
      shippingAddress: (hasAddress
        ? { name: address!.name!, phone: address!.phone!, address: address!.address! }
        : undefined) as IPlaceOrderPayload["shippingAddress"],
      orderItems: cartItems.map((c) => ({
        productId: String(c.productId),
        selectedSize: c.selectedSize,
        quantity: c.quantity,
      })),
      promoCode: payload.promoCode?.trim() || undefined,
      successUrl: payload.successUrl,
      cancelUrl: payload.cancelUrl,
    });
  }
}
