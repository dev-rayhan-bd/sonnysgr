import AggregationBuilder from "../../../builder/AggregationBuilder";
import OrderPaymentModel from "../../OrderPayment/OrderPayment.model";
import { OrderModel } from "../../Order/Order.model";
import BuyerModel from "../../Buyer/Buyer.model";
import RetailerModel from "../../Retailer/Retailer.model";
import PayoutModel from "../../Retailer/Payout.model";
import RefundRequestModel from "../../Refund/Refund.model";
import { RetailerFinancialSubService } from "../../Retailer/subServices/RetailerFinancialSubService";
import { dateRangeMatch, lookupOne } from "../dashboard.shared";

type TQuery = Record<string, unknown>;

const buyerLookup = () => lookupOne(BuyerModel.collection.name, "buyerId", "buyer", { name: 1, image: 1 });
const orderLookup = () =>
  lookupOne(OrderModel.collection.name, "orderId", "order", {
    orderNumber: 1,
    orderStatus: 1,
    paymentStatus: 1,
    totalAmount: 1,
  });

/** Stripe order payments ledger. `gatewayResponse` is never returned. */
const getTransactions = async (query: TQuery) =>
  new AggregationBuilder(OrderPaymentModel, query, dateRangeMatch(query))
    .filter({ status: "string", gateway: "string", paymentType: "string" })
    .search(["transactionId"])
    .sort()
    .execute([...buyerLookup(), ...orderLookup(), { $project: { gatewayResponse: 0, __v: 0 } }]);

/** Refund module requests (Pending / Approved / Rejected). */
const getRefunds = async (query: TQuery) =>
  new AggregationBuilder(RefundRequestModel, query, dateRangeMatch(query))
    .filter({ status: "string", retailerId: "objectId" })
    .search(["reason", "description"])
    .sort("-createdAt")
    .execute([
      ...buyerLookup(),
      ...orderLookup(),
      ...lookupOne(RetailerModel.collection.name, "retailerId", "retailer", { name: 1, image: 1 }),
      {
        $project: {
          buyer: 1,
          order: 1,
          retailer: 1,
          reason: 1,
          description: 1,
          requestedAmount: 1,
          approvedAmount: 1,
          status: 1,
          retailerNote: 1,
          resolvedAt: 1,
          createdAt: 1,
        },
      },
    ]);

/** All retailer payout requests across the platform. */
const getPayouts = async (query: TQuery) =>
  new AggregationBuilder(PayoutModel, query, dateRangeMatch(query, "requestedAt"))
    .filter({ status: "string", payoutMethod: "string", retailerId: "objectId" })
    .search(["transactionReference", "adminNote"])
    .sort("-requestedAt")
    .execute(lookupOne(RetailerModel.collection.name, "retailerId", "retailer", { name: 1, email: 1, image: 1 }));

/** Approve / complete / reject a payout (same engine as PATCH /retailer/admin-process-payout/:id). */
const processPayout = async (
  payoutId: string,
  payload: { status: "COMPLETED" | "REJECTED" | "PROCESSING"; transactionReference?: string; adminNote?: string },
) => RetailerFinancialSubService.adminProcessPayout(payoutId, payload);

const AdminFinanceService = { getTransactions, getRefunds, getPayouts, processPayout };

export default AdminFinanceService;
