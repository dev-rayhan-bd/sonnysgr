import mongoose from 'mongoose';
import AppError from '../../../errors/AppError';
import { StatusCodes } from 'http-status-codes';
import { IJwtPayload } from '../../../../interface/jwt.interface';
import { IProduct, TAddProductPayload } from '../Product.interface';
import { ProductModel, ProductVariantModel } from '../Product.model';
import AuthModel from '../../auth/auth.model';
import { uploadMultipleToCloud, deleteFromCloud } from '../../../../helper/cloudStorage';
import { ENUM_PRODUCT_AVAILABILITY, ENUM_PRODUCT_TYPE } from '../../../../utilities/enum';
import { ProductBarcodeSubService } from './ProductBarcodeSubService';
import { resolveProductCategory } from '../Product.category';
import { readSneakerAttributes } from '../Product.attributes';

/**
 * Sub-Service dedicated to Product Creation, Updating, and Deletion
 */
export class ProductCommandSubService {
  /**
   * Add new product with multi-size variants and images uploaded to Cloudinary / AWS S3
   */
  static async addProduct(
    userDetails: IJwtPayload,
    files: Express.Multer.File[],
    payload: any
  ): Promise<IProduct> {
    const { profileId, authId } = userDetails;

    // Verify retailer is active
    const auth = await AuthModel.findById(authId);
    if (!auth || auth.status !== 'Active') {
      throw new AppError(StatusCodes.FORBIDDEN, `${auth?.status || 'Inactive'} user cannot add products.`);
    }

    if (!files || files.length === 0) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'At least one product image is required.');
    }

    // Parse variants if sent as stringified JSON in form-data
    let parsedVariants: any[] = [];
    if (payload.variant) {
      parsedVariants = typeof payload.variant === 'string' ? JSON.parse(payload.variant) : payload.variant;
    } else if (payload.variants) {
      parsedVariants = typeof payload.variants === 'string' ? JSON.parse(payload.variants) : payload.variants;
    }

    // The category dropdown. Accepts an id or a slug, and is validated before any upload so
    // a bad value fails fast instead of after images have gone to the cloud.
    const category = await resolveProductCategory(payload.categoryId ?? payload.category);

    // Colorway / condition, read from the flat fields or `sneakerAttributes` (object or JSON
    // string). Checked before any upload, so a bad condition fails fast.
    const attrs = readSneakerAttributes(payload);

    // Barcodes scanned from the box (one per size); checked before any upload happens
    const barcodes = await ProductBarcodeSubService.assertBarcodesAvailable(
      profileId,
      parsedVariants.map((v) => v.barcode)
    );

    // Standardize variant structure
    const formattedVariants = parsedVariants.map((v, i) => ({
      gender: v.gender || payload.gender || 'Men',
      size: String(v.size),
      stock: Number(v.stock) || 0,
      price: Number(v.price) || Number(payload.price) || 0,
      costPrice: v.costPrice !== undefined && v.costPrice !== null && v.costPrice !== '' ? Number(v.costPrice) : null,
      reservedStock: 0,
      barcode: barcodes[i],
    }));

    // Upload product images to Cloudinary (or S3 if configured)
    const uploadResults = await uploadMultipleToCloud(files, 'products');
    const imageUrls = uploadResults.map((img) => img.url);

    // Calculate base price from variants if not specified
    let basePrice = Number(payload.price);
    if ((!basePrice || basePrice <= 0) && formattedVariants.length > 0) {
      basePrice = Math.min(...formattedVariants.map((v) => v.price));
    }

    // Availability parsing matching UI (Active vs Coming Soon)
    let availability = payload.availability || ENUM_PRODUCT_AVAILABILITY.ACTIVE;
    if (payload.availability === 'Coming Soon') {
      availability = ENUM_PRODUCT_AVAILABILITY.COMING_SOON;
    }

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const productDoc: any = {
        retailerId: new mongoose.Types.ObjectId(profileId),
        type: category?.legacyType || payload.type || ENUM_PRODUCT_TYPE.SHOES,
        categoryId: category?._id || null,
        name: payload.name,
        brand: payload.brand,
        description: payload.description || '',
        price: basePrice,
        images: imageUrls,
        styleCode: payload.styleCode || payload.sku || '',
        availability,
        variant: formattedVariants,
        sneakerAttributes: {
          colorway: attrs.colorway || '',
          condition: attrs.condition || 'New',
        },
      };

      const [createdProduct] = await ProductModel.create([productDoc], { session });

      // Sync individual variant records for fast SKU lookups
      if (formattedVariants.length > 0) {
        const variantDocs = formattedVariants.map((v) => ({
          productId: createdProduct._id,
          retailerId: new mongoose.Types.ObjectId(profileId),
          size: v.size,
          price: v.price,
          stock: v.stock,
          reservedStock: 0,
          sku: payload.styleCode || '',
          barcode: v.barcode,
          isActive: availability === ENUM_PRODUCT_AVAILABILITY.ACTIVE,
        }));
        await ProductVariantModel.insertMany(variantDocs, { session });
      }

      await session.commitTransaction();
      return createdProduct;
    } catch (error) {
      await session.abortTransaction();
      // Rollback uploaded images from cloud on database failure
      await Promise.all(uploadResults.map((img) => deleteFromCloud(img.key).catch(() => {})));
      throw error;
    } finally {
      session.endSession();
    }
  }

  /**
   * Edit existing product and update images in Cloud Storage
   */
  static async editProduct(
    userDetails: IJwtPayload,
    productId: string,
    files: Express.Multer.File[] | undefined,
    payload: any
  ): Promise<IProduct> {
    const { profileId } = userDetails;

    const product = await ProductModel.findOne({
      _id: productId,
      retailerId: profileId,
    });

    if (!product) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Product not found or unauthorized.');
    }

    // Same reading as create (flat fields or `sneakerAttributes` object / JSON string).
    // Done before any upload, so a bad condition cannot leave orphaned images behind.
    const attrs = readSneakerAttributes(payload);

    const updateData: any = {};
    if (payload.name) updateData.name = payload.name;
    if (payload.brand) updateData.brand = payload.brand;
    if (payload.description !== undefined) updateData.description = payload.description;
    if (payload.price) updateData.price = Number(payload.price);
    if (payload.styleCode) updateData.styleCode = payload.styleCode;
    if (payload.availability) updateData.availability = payload.availability;

    // Moving a product between categories; `type` follows so legacy filters stay consistent
    const newCategory = payload.categoryId ?? payload.category;
    if (newCategory !== undefined) {
      const category = await resolveProductCategory(newCategory);
      updateData.categoryId = category?._id || null;
      if (category?.legacyType) updateData.type = category.legacyType;
    } else if (payload.type) {
      updateData.type = payload.type;
    }

    // Handle new images upload
    if (files && files.length > 0) {
      const uploadResults = await uploadMultipleToCloud(files, 'products');
      const newUrls = uploadResults.map((img) => img.url);
      updateData.images = newUrls;

      // Delete old images from cloud
      if (product.images && product.images.length > 0) {
        product.images.forEach((oldUrl: string) => deleteFromCloud(oldUrl).catch(() => {}));
      }
    }

    // Handle variants update
    if (payload.variant || payload.variants) {
      const raw = payload.variant || payload.variants;
      const parsed: any[] = typeof raw === 'string' ? JSON.parse(raw) : raw;
      // A size sent without "barcode" keeps the one it already had; send null to remove it
      const previous = new Map((product.variant || []).map((v: any) => [String(v.size), v.barcode ?? null]));
      const previousCost = new Map<string, number | null>(
        (product.variant || []).map((v: any) => [String(v.size), v.costPrice ?? null])
      );
      // Always carry reservedStock from the stored variant — never accept client-sent value
      const previousReserved = new Map<string, number>(
        (product.variant || []).map((v: any) => [String(v.size), Number(v.reservedStock || 0)])
      );
      const barcodes = await ProductBarcodeSubService.assertBarcodesAvailable(
        profileId,
        parsed.map((v) => (v.barcode === undefined ? previous.get(String(v.size)) : v.barcode)),
        productId
      );
      updateData.variant = parsed.map((v: any, i: number) => ({
        gender: v.gender || 'Men',
        size: String(v.size),
        stock: Number(v.stock) || 0,
        price: Number(v.price) || updateData.price || product.price,
        costPrice:
          v.costPrice !== undefined && v.costPrice !== null && v.costPrice !== ''
            ? Number(v.costPrice)
            : previousCost.get(String(v.size)) ?? null,
        reservedStock: previousReserved.get(String(v.size)) ?? 0,
        barcode: barcodes[i],
      }));
    }

    if (payload.type) updateData.type = payload.type;

    if (attrs.colorway !== undefined) {
      updateData['sneakerAttributes.colorway'] = attrs.colorway;
    }
    if (attrs.condition) {
      updateData['sneakerAttributes.condition'] = attrs.condition;
    }

    const oldPrice = product.price;
    const oldVariants: Map<string, number> = new Map(
      (product.variant || []).map((v: any) => [String(v.size), Number(v.stock || 0)])
    );

    const updated = await ProductModel.findByIdAndUpdate(
      productId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!updated) {
      throw new AppError(StatusCodes.INTERNAL_SERVER_ERROR, 'Failed to update product.');
    }

    // Fire-and-forget wishlist alerts
    setImmediate(async () => {
      try {
        const { WishlistAlertSubService } = await import('../../Buyer/wishlist/subServices/WishlistAlertSubService');
        // Price drop alert
        const newPrice = updated.price;
        if (newPrice < oldPrice) {
          await WishlistAlertSubService.triggerPriceDropAlerts(productId, oldPrice, newPrice);
        }
        // Restock alerts per size
        for (const v of updated.variant || []) {
          const oldStock = oldVariants.get(String(v.size)) ?? 0;
          if (oldStock === 0 && Number(v.stock) > 0) {
            const retailer = await import('../../Retailer/Retailer.model').then(m => m.default.findById(profileId).select('name').lean()) as any;
            await WishlistAlertSubService.triggerRestockAlerts(productId, String(v.size), retailer?.name || 'the store');
          }
        }
      } catch (_) {}
    });

    return updated;
  }

  /**
   * Delete product and clean up its cloud assets
   */
  static async deleteProduct(
    userDetails: IJwtPayload,
    productId: string
  ): Promise<null> {
    const { profileId } = userDetails;

    const product = await ProductModel.findOneAndDelete({
      _id: productId,
      retailerId: profileId,
    });

    if (!product) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Product not found or unauthorized.');
    }

    // Clean up images from cloud
    if (product.images && product.images.length > 0) {
      product.images.forEach((img: string) => deleteFromCloud(img).catch(() => {}));
    }

    // Remove child variants
    await ProductVariantModel.deleteMany({ productId });

    return null;
  }
}
