import ApiError from "../../../../error/ApiError";
import { uploadToCloud } from "../../../../helper/cloudStorage";
import { TLoginUser } from "../../auth/auth.interface";
import AdminModel from "./Admin.model";
import { IAdmin } from "./Dashboard.interface";
import config from "../../../../config";
import bcrypt from "bcrypt";
import { JwtPayload, Secret, SignOptions } from "jsonwebtoken";
import { createToken } from "../../../../helper/jwtHelper";
import { IChangePassword } from "../../User/User.interface";
import deleteOldFile from "../../../../utilities/deleteFile";
import AdminPasswordRecoveryService from "./AdminPasswordRecovery.service";
// import PostModel from "../Post/Post.model";
// import { ENUM_POST_STATUS } from "../../../../utilities/enum";

const registerAdminService = async (payload: IAdmin) => {
  const { name, email, password, phone, address, contact, role, permissions } = payload;

  const hashedPassword = await bcrypt.hash(
    password,
    Number(config.bcrypt.salt_round || 10),
  );

  const admin = await AdminModel.create({
    name: name,
    email: email.toLowerCase(),
    password: hashedPassword,
    phone: phone,
    address,
    contact,
    role: role === "Super_Admin" ? "Super_Admin" : "Admin",
    permissions: permissions || [],
  });

  if (!admin) {
    throw new ApiError(500, "Failed to create new Admin");
  }

  return {
    name: admin.name,
    email: admin.email,
    phone: admin.phone,
    role: admin.role,
  };
};

const loginAdminService = async (payload: TLoginUser) => {
  const { email, password } = payload;

  // Service logic goes here
  const admin = await AdminModel.findOne({ email: email.trim().toLowerCase() });

  // Wrong email and wrong password are the same 401 with the same message: a 404 told anyone
  // probing the login which emails belong to an admin, and 403 means "authenticated, not allowed".
  const INVALID_LOGIN = "Invalid email or password.";

  if (!admin) {
    throw new ApiError(401, INVALID_LOGIN);
  }

  // if (!user.isVerified) {
  //     throw new ApiError(
  //         403,
  //         'You are not verified user . Please verify your email'
  //     );
  // }

  // checking if the password is correct ----
  // if (user.password && !(await UserModel.isPaswordMatched(password, user.password))) {
  //     throw new ApiError(403, 'Password do not match');
  // }

  // if(!comparePassword(password,user.password)){
  //     throw new ApiError(403,'Password do not match');
  // }

  const isPasswordMatched = await bcrypt.compare(password, admin.password);
  if (!isPasswordMatched) {
    throw new ApiError(401, INVALID_LOGIN);
  }

  // Checked only after the password, so it cannot be used to discover blocked admin accounts
  if (admin.isBlocked) {
    throw new ApiError(403, "This admin is blocked");
  }

  //generate token
  const tokenPayload = {
    userId: admin?._id as string,
    role: admin?.role,
    email: admin?.email,
  };

  const accessToken: string = createToken(
    tokenPayload,
    config.jwt.secret as Secret,
    config.jwt.expires_in as SignOptions["expiresIn"],
  );

  const newUser: object = {
    name: admin?.name,
    email: admin?.email,
    phone: admin?.phone,
    role: admin.role,
  };

  return { newUser, accessToken };
};
const getMyProfileService = async (userDetails: JwtPayload) => {
  const { userId } = userDetails;
  if (!userId) {
    throw new ApiError(400, "Admin ID is required");
  }

  const admin = await AdminModel.findById(userId).select("-password -passwordHash -verificationCode -verificationCodeExpiresAt -isTotpEnabled -totpSecret -__v");
  if (!admin) {
    throw new ApiError(404, "Admin profile not found");
  }

  return admin;
};

const editProfileService = async (
  userDetails: JwtPayload,
  file: Express.Multer.File | undefined,
  payload: Partial<IAdmin>,
) => {
  const { userId } = userDetails;

  if (!userId) {
    throw new ApiError(400, "Admin id is required to edit admin profile");
  }

  const admin = await AdminModel.findById(userId);

  // Handle image update
  if (file) {
    const previousImage = admin.image as string | undefined;
    admin.image = (await uploadToCloud(file, "admins")).url;
    deleteOldFile(previousImage);
  }

  if (payload.name) admin.name = payload.name;
  if (payload.contact) admin.contact = payload.contact;
  if (payload.address) admin.address = payload.address;

  await admin.save();

  return null;
};

const changeAdminPasswordService = async (
  userDetails: JwtPayload,
  payload: IChangePassword,
) => {
  // Service logic goes here
  const { userId } = userDetails;
  const { oldPassword, newPassword } = payload;

  const admin = await AdminModel.findById(userId).select("+password");
  if (!admin) {
    throw new ApiError(404, "Admin not found to change password");
  }

  // const isPasswordMatched = await user.isPasswordMatched(oldPassword);
  // if(!isPasswordMatched){
  //     throw new ApiError(400,'Old password is incorrect');
  // }

  const isPasswordMatched = await bcrypt.compare(oldPassword, admin.password);
  if (!isPasswordMatched) {
    throw new ApiError(400, "Old password is incorrect");
  }

  const hashedPassword = await bcrypt.hash(
    newPassword,
    Number(config.bcrypt.salt_round || 10),
  );

  admin.password = hashedPassword;

  await admin.save();

  return null;
};

const deleteAdminService = async (userDetails: JwtPayload) => {
  const { userId } = userDetails;
  if (!userId) {
    throw new ApiError(400, "User id is required to delete account");
  }

  const deletedAccount = await AdminModel.findByIdAndDelete(userId);

  if (!deletedAccount) {
    throw new ApiError(500, "Failed to delete admin account.");
  }

  deleteOldFile(deletedAccount.image);

  return null;
};

const blockAdminService = async (userId: string) => {
  // const {userId} = query;

  if (!userId) {
    throw new ApiError(400, "Admin id is required to block a admin");
  }

  const admin = await AdminModel.findById(userId);
  if (!admin) {
    throw new ApiError(404, "Admin not found to block");
  }
  if (admin.role === "Super_Admin") {
    throw new ApiError(403, "A Super Admin cannot be blocked");
  }

  //block unblock admin
  admin.isBlocked = !admin.isBlocked;
  await admin.save();

  let msg;
  if (admin.isBlocked) msg = "Admin is blocked successfully.";
  else msg = "Admin is unblocked.";

  return { admin: { name: admin.name }, msg };
};

// const dashboardStatService = async () => {

//     const [totalUsers,totalPosts,activePost] = await Promise.all([
//         UserModel.countDocuments(),
//         PostModel.countDocuments(),
//         PostModel.countDocuments({status: { $ne: ENUM_POST_STATUS.DELIVERED}})
//     ]);

//     return {
//         totalUsers,
//         totalPosts,
//         activePost
//     }

// };

const DashboardService = {
  registerAdminService,
  loginAdminService,
  // forgotPasswordService,
  ...AdminPasswordRecoveryService,
  editProfileService,
  changeAdminPasswordService,
  deleteAdminService,
  blockAdminService,
  // dashboardStatService,
  getMyProfileService,
  // salesActivityService
};

export default DashboardService;
