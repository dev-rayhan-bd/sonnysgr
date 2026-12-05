import mongoose from 'mongoose';
import AppError from '../../../errors/AppError';
import { StatusCodes } from 'http-status-codes';
import { ProductModel, RecentlyViewedModel } from '../Product.model';
import QueryBuilder from '../../../builder/QueryBuilder';
import { approvedStoreMatch, buyerVisibleProductMatch } from '../Product.visibility';
import { attachOffer, attachOffers } from '../../Promotion/Promotion.offers';

/**
 * Sub-Service dedicated to Product Catalog Feeds & Relational Details
 */
export class ProductCatalogSubService {
  /**
   * Get all products with standardized QueryBuilder (search, filter, sort, paginate)
   */
  static async getAllProducts(query: Record<string, unknown>) {
    const queryBuilder = new QueryBuilder(ProductModel.find(await buyerVisibleProductMatch()), query)
      .search(['name', 'brand', 'styleCode', 'sneakerAttributes.colorway'])
      .filter()
      .sort()
      .paginate()
      .fields();

    const [rawProducts, meta] = await Promise.all([
      queryBuilder.modelQuery.lean(),
      queryBuilder.countTotal(),
    ]);

    const safeProducts = (rawProducts as any[]).map((p) => ({
      ...p,
      variant: Array.isArray(p.variant)
        ? p.variant.map(({ costPrice: _cp, ...v }: any) => v)
        : p.variant,
    }));

    // So a pair on sale shows its offer in the catalog too, not only inside a store page
    const products = await attachOffers(safeProducts);

    return { products, meta };
  }

  /**
   * Get product details with Retailer Store Info via native MongoDB Aggregation ($lookup)
   * Strictly zero .populate()
   */
  static async getProductDetailById(productId: string, retailerId?: string) {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid product ID.');
    }

    const objectId = new mongoose.Types.ObjectId(productId);

    const pipeline: any[] = [
      { $match: { _id: objectId } },
      // Join Retailer Store Information
      {
        $lookup: {
          from: 'retailers',
          localField: 'retailerId',
          foreignField: '_id',
          as: 'retailer',
        },
      },
      { $unwind: { path: '$retailer', preserveNullAndEmptyArrays: true } },
      // A listing is only openable while its store is approved, so the detail page
      // cannot be reached for stock the catalog refuses to show.
      { $match: { 'retailer.isApproved': true } },
      {
        $project: {
          name: 1,
          type: 1,
          categoryId: 1,
          brand: 1,
          price: 1,
          images: 1,
          description: 1,
          styleCode: 1,
          availability: 1,
          variant: 1,
          sneakerAttributes: 1,
          createdAt: 1,
          'retailer._id': 1,
          'retailer.name': 1,
          'retailer.image': 1,
          'retailer.address': 1,
          'retailer.phone': 1,
          'retailer.averageRating': 1,
          'retailer.badge': 1,
          'retailer.location': 1,
          // prep time / hold duration / pickup window shown on the product page
          'retailer.storeSettings': 1,
        },
      },
    ];

    const result = await ProductModel.aggregate(pipeline);
    if (!result || result.length === 0) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Product not found.');
    }

    // The detail screen is where the buyer decides, so the running offer belongs here most.
    // Only the owning retailer sees variant.costPrice (for editing inventory); buyers never do.
    const raw = result[0];
    const isOwnerRetailer =
      Boolean(retailerId) && String(raw.retailer?._id) === String(retailerId);
    const product = isOwnerRetailer
      ? raw
      : {
          ...raw,
          variant: Array.isArray(raw.variant)
            ? raw.variant.map(({ costPrice: _cp, ...v }: any) => v)
            : raw.variant,
        };

    return await attachOffer({ ...product, retailerId: product.retailer?._id });
  }

  static async recordProductView(buyerId: string, productId: string) {
    await RecentlyViewedModel.updateOne(
      { buyerId: new mongoose.Types.ObjectId(buyerId), productId: new mongoose.Types.ObjectId(productId) },
      { $set: { viewedAt: new Date() } },
      { upsert: true }
    );
  }

  static async clearRecentlyViewed(buyerId: string) {
    const result = await RecentlyViewedModel.deleteMany({ buyerId: new mongoose.Types.ObjectId(buyerId) });
    return { deletedCount: result.deletedCount };
  }

  static async removeRecentlyViewed(buyerId: string, productId: string) {
    const result = await RecentlyViewedModel.deleteOne({
      buyerId: new mongoose.Types.ObjectId(buyerId),
      productId: new mongoose.Types.ObjectId(productId),
    });
    return { deletedCount: result.deletedCount };
  }

  static async getRecentlyViewed(buyerId: string, query: Record<string, unknown>) {
    const limit = Number(query.limit) || 20;

    const result = await RecentlyViewedModel.aggregate([
      { $match: { buyerId: new mongoose.Types.ObjectId(buyerId) } },
      { $sort: { viewedAt: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'products',
          localField: 'productId',
          foreignField: '_id',
          pipeline: [
            { $match: await buyerVisibleProductMatch() },
            {
              $lookup: {
                from: 'retailers',
                localField: 'retailerId',
                foreignField: '_id',
                pipeline: [{ $project: { name: 1, image: 1, address: 1 } }],
                as: 'retailer',
              },
            },
            { $unwind: { path: '$retailer', preserveNullAndEmptyArrays: true } },
            { $project: { name: 1, type: 1, categoryId: 1, retailerId: 1, styleCode: 1, brand: 1, price: 1, images: 1, availability: 1, sneakerAttributes: 1, retailer: 1 } },
          ],
          as: 'product',
        },
      },
      // Not preserved: a product whose store lost approval drops out of the history
      // instead of surfacing as a row with nothing but a timestamp.
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: false } },
      { $replaceRoot: { newRoot: { $mergeObjects: ['$product', { viewedAt: '$viewedAt' }] } } },
    ]);

    return await attachOffers(result);
  }

  static async getNewArrivals(query: Record<string, unknown>) {
    const limit = Number(query.limit) || 20;
    const page = Number(query.page) || 1;
    const skip = (page - 1) * limit;
    const days = Number(query.days) || 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const pipeline: mongoose.PipelineStage[] = [
      { $match: { ...(await approvedStoreMatch()), availability: 'Active', createdAt: { $gte: since } } },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: 'retailers',
                localField: 'retailerId',
                foreignField: '_id',
                pipeline: [{ $project: { name: 1, image: 1, address: 1 } }],
                as: 'retailer',
              },
            },
            { $unwind: { path: '$retailer', preserveNullAndEmptyArrays: true } },
            { $project: { name: 1, type: 1, categoryId: 1, retailerId: 1, styleCode: 1, brand: 1, price: 1, images: 1, availability: 1, sneakerAttributes: 1, createdAt: 1, retailer: 1 } },
          ],
          total: [{ $count: 'count' }],
        },
      },
    ];

    const [result] = await ProductModel.aggregate(pipeline);
    const total = result?.total?.[0]?.count ?? 0;
    const data = await attachOffers(result?.data ?? []);

    return { meta: { page, limit, total }, data };
  }
}

