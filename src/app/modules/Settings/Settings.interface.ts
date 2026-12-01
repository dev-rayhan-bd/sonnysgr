import { Types } from "mongoose";

export interface ISettings {
    // id: string;
    description: string;
}

export interface IFaq{
    question: string;
    answer: string;
}

/** Public contact-us submission; see HelpAndSupportSchema for why it carries no order. */
export interface IHelpAndSupport {
    name?: string;
    phone: string;
    email: string;
    description: string;
    status: string;
    createdAt: Date;
}

export interface IReport {
    buyerId: Types.ObjectId;
    productId: Types.ObjectId;
    type: string;
    images: string[];
    content: string;
    contactMethod: string;
    isUrgent: boolean;
    createdAt: Date;
}