import { IJwtPayload } from "../../../interface/jwt.interface";
import { ResellerProfileSubService } from "./subServices/ResellerProfileSubService";
import { ResellerDashboardSubService } from "./subServices/ResellerDashboardSubService";
import { IVisibilityControls } from "./Reseller.interface";
import PairsServices from "../Pairs/Pairs.service";

export class ResellerFacadeService {
  static async getDashboardMetrics(user: IJwtPayload) {
    return ResellerDashboardSubService.getDashboardMetrics(user);
  }

  static async getProfileStatData(user: IJwtPayload) {
    return ResellerDashboardSubService.getProfileStatData(user);
  }

  static async getMyProfile(user: IJwtPayload) {
    return ResellerProfileSubService.getMyProfile(user);
  }

  static async getPublicResellerProfile(resellerId: string) {
    return ResellerProfileSubService.getPublicResellerProfile(resellerId);
  }

  static async updateProfile(
    user: IJwtPayload,
    files: { profileImage?: Express.Multer.File[]; coverImage?: Express.Multer.File[] } | undefined,
    payload: any
  ) {
    return ResellerProfileSubService.updateProfile(user, files, payload);
  }

  static async updateVisibilityControls(
    user: IJwtPayload,
    controls: Partial<IVisibilityControls>
  ) {
    return ResellerProfileSubService.updateVisibilityControls(user, controls);
  }

  static async makeRequestForPair(user: IJwtPayload, payload: any) {
    // The Pairs module owns pair requests: it checks variant stock and notifies the reseller.
    // The copy that used to live in Reseller.service did neither.
    return PairsServices.makeRequestForPairService(user, payload);
  }
}
