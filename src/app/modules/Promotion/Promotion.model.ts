import { model, Schema, models } from "mongoose";
import { IPromotion } from "./Promotion.interface";
import { ENUM_PROMOTION_DISCOUNT_KIND, ENUM_PROMOTION_RECEIVER_TYPE, ENUM_PROMOTION_SEND_METHOD, ENUM_PROMOTION_STATUS, ENUM_PROMOTION_TYPE } from "../../../utilities/enum";


const PromotionSchema = new Schema<IPromotion>(
  {
    retailerID: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "Retailer",
    },

    type: {
      type: String,
      required: true,
      enum: Object.values(ENUM_PROMOTION_TYPE),
      default: ENUM_PROMOTION_TYPE.GENERAL_ANNOUNCEMENT,
    },

    images: {
      type: [String],
      default: []
    },

    title: {
      type: String,
      required: true,
    },

    content: {
      type: String,
      required: true,
    },

    /**
     * The push notification copy, which the wizard collects separately from the promotion's
     * own title and message. Falls back to `title` / `content` when the store leaves it blank.
     */
    pushTitle: {
      type: String,
      default: "",
    },

    pushBody: {
      type: String,
      default: "",
    },

    // REQUIREMENTS 17.2 — the app has always collected these; they had nowhere to go
    discount: {
      type: {
        kind: {
          type: String,
          enum: Object.values(ENUM_PROMOTION_DISCOUNT_KIND),
          required: true,
        },
        // Percent for PERCENT, currency amount for AMOUNT, 0 for CUSTOM
        value: { type: Number, default: 0, min: 0 },
        label: { type: String, default: "" },
      },
      default: null,
      _id: false,
    },

    // Which stock the promotion is about. Both empty means the whole store.
    targeting: {
      keywords: { type: [String], default: [] },
      /** Admin-managed categories this offer covers. */
      categoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
      /** Their names, kept alongside so an old client reading the document still sees them. */
      categories: { type: [String], default: [] },
    },

    // Only meaningful for the "My Size Audience" recipient; empty means every nearby size
    targetSizes: {
      type: [Number],
      default: [],
    },

    /**
     * The audiences this promotion targets. The app lets a store tick all three at once,
     * so this is the field the dispatch reads; overlapping buyers are counted once.
     */
    recipients: {
      type: [String],
      enum: Object.values(ENUM_PROMOTION_RECEIVER_TYPE),
      default: [],
    },

    /** The original single-audience field, kept so existing promotions still resolve. */
    recepient: {
      type: String,
      required: true,
      enum: Object.values(ENUM_PROMOTION_RECEIVER_TYPE),
    },

    sendMethod: {
      type: String,
      required: true,
      enum: Object.values(ENUM_PROMOTION_SEND_METHOD),
    },

    scheduledAt: {
      type: Date,
      default: null,
    },

    duration: {
      type: Number,
      required: true,
      default: 1, // Hours
    },

    startAt: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: Object.values(ENUM_PROMOTION_STATUS),
      default: ENUM_PROMOTION_STATUS.DRAFT,
    },

    isActive: {
      type: Boolean,
      default: false,
    },

    // Recorded at dispatch so the Promotions list can show a real number instead of "–"
    reach: {
      type: Number,
      default: 0,
    },

    dispatchedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const PromotionModel = models.Promotion || model<IPromotion>("Promotion", PromotionSchema);

export default PromotionModel;