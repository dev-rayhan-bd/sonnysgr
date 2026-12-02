import mongoose from "mongoose";
import { StatusCodes } from "http-status-codes";
import AppError from "../../../errors/AppError";
import { ProductModel } from "../../Product/Product.model";
import RetailerModel from "../../Retailer/Retailer.model";
import { PendingOrderSubService } from "../../OrderPayment/subServices/PendingOrderSubService";
import { HOLD_DEPOSIT_RULES, roundMoney } from "../../OrderPayment/OrderPayment.constant";
import { STORE_SETTINGS_LIMITS, DEFAULT_STORE_SETTINGS } from "../../Retailer/Retailer.constant";
import { ENUM_PRODUCT_AVAILABILITY } from "../../../../utilities/enum";
import { resolveOfferPrice } from "../../Promotion/Promotion.offers";

/** Hold windows the sheet offers, clamped to what the store allows. */
const DURATION_CHOICES = [1, 3, 6, 12, 24, 48, 72];

/**
 * Sub-Service backing the "Hold with Deposit" sheet.
 *
 * Everything that sheet prints — the hold duration, the deposit, what is left to pay in store,
 * the refund rules — is decided by server-side rules. Without this endpoint the app had to
 * reimplement `min($30, 20%)` itself, so any rule change would make it quote a number the
 * checkout then rejects. Here the quote and the charge come from the same function.
 */
export class HoldPolicySubService {
  static async getHoldOptions(
    productId: string,
    query: { selectedSize?: string; size?: string; quantity?: string | number }
  ) {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, "Invalid product ID format.");
    }

    const product = (await ProductModel.findById(productId)
      .select("name brand styleCode type categoryId images price variant retailerId availability")
      .lean()) as any;

    if (!product) {
      throw new AppError(StatusCodes.NOT_FOUND, "Product not found.");
    }

    // A store that lost approval must not be able to take deposits
    const store = (await RetailerModel.findOne({ _id: product.retailerId, isApproved: true })
      .select("name storeSettings")
      .lean()) as any;

    if (!store) {
      throw new AppError(StatusCodes.BAD_REQUEST, "This store is not currently available.");
    }

    const requestedSize = query.selectedSize ?? query.size;
    const variant = requestedSize
      ? (product.variant || []).find((v: any) => String(v.size) === String(requestedSize))
      : undefined;

    if (requestedSize && !variant) {
      throw new AppError(
        StatusCodes.NOT_FOUND,
        `Size ${requestedSize} is not available for this product.`
      );
    }

    const quantity = Math.max(1, Number(query.quantity) || 1);
    const availableStock = variant ? variant.stock || 0 : 0;

    if (variant && availableStock < quantity) {
      throw new AppError(
        StatusCodes.BAD_REQUEST,
        `Only ${availableStock} left in size ${requestedSize}.`
      );
    }

    // Same offer the checkout applies, so the deposit quoted here is the one charged
    const listPrice = variant?.price || product.price;
    const priced = await resolveOfferPrice(product, listPrice);
    const unitPrice = roundMoney(priced.unitPrice);
    const totalAmount = roundMoney(unitPrice * quantity);

    // The same call the checkout makes, so the sheet cannot quote a rejected number
    const minimumDeposit = PendingOrderSubService.resolveDeposit(totalAmount);
    const payInStore = roundMoney(totalAmount - minimumDeposit);

    const storeHoldHours =
      store.storeSettings?.holdDurationHours || DEFAULT_STORE_SETTINGS.holdDurationHours;
    const maxHoldHours = Math.min(storeHoldHours, STORE_SETTINGS_LIMITS.holdDurationHours.max);

    return {
      product: {
        _id: product._id,
        name: product.name,
        image: product.images?.[0] || "",
        selectedSize: requestedSize ?? null,
        quantity,
        unitPrice,
        originalUnitPrice: listPrice,
        totalAmount,
        offer: priced.offer,
      },
      store: {
        _id: store._id,
        name: store.name,
      },
      holdPolicy: {
        /** The store's own window, and what the picker may offer. */
        defaultHoldHours: maxHoldHours,
        maxHoldHours,
        durationOptions: DURATION_CHOICES.filter((h) => h <= maxHoldHours),
        minimumDeposit,
        /** The buyer may pay more than the minimum, never less, and never more than the total. */
        maximumDeposit: totalAmount,
        payInStore,
        depositRule: `The lower of $${HOLD_DEPOSIT_RULES.flatCapUsd} and ${Math.round(
          HOLD_DEPOSIT_RULES.percentOfTotal * 100
        )}% of the price`,
        refundOnBuyerCancel: HOLD_DEPOSIT_RULES.refundOnBuyerCancel,
        forfeitedIfNotCollected: true,
        /** The countdown starts when the deposit is paid, not when the sheet is opened. */
        countdownStartsAfterPayment: true,
      },
      /** Whether a hold can actually be started right now. */
      canHold:
        !!variant &&
        availableStock >= quantity &&
        product.availability === ENUM_PRODUCT_AVAILABILITY.ACTIVE,
      availableStock,
    };
  }
}

export default HoldPolicySubService;
