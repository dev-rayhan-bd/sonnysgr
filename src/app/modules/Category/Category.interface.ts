import { Types } from "mongoose";

export interface ICategory {
  _id?: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  /** The legacy `Product.type` this category covers, so old products still match. */
  legacyType: string | null;
  isActive: boolean;
  sortOrder: number;
  productCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}
