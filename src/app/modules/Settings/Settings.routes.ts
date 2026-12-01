import express from "express";
import {auth} from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import SettingsValidations from "./Settings.validation";
import SettingsController from "./Settings.controller";


const settingsRouter = express.Router();

//contact us routes — public submit, admin-only read and delete
settingsRouter.post(
    "/submit-contact-us",
    validateRequest(SettingsValidations.helpAndSupportValidation),
    SettingsController.submitHelpAndSupport
);

settingsRouter.get(
    "/get-contact-us",
    auth(["Admin", "Super_Admin"]),
    SettingsController.getHelpAndSupport
);
settingsRouter.delete(
    "/delete-contact-us/:id",
    auth(["Admin", "Super_Admin"]),
    SettingsController.deleteHelpAndSupport
);


//privacy policy — public read, admin-only write
settingsRouter.get(
    "/get-privacy-policy",
    SettingsController.getPrivacyPolicy
);

// Single document: the id-less form creates it the first time, /:id stays for existing callers
settingsRouter.patch(
    "/update-privacy-policy",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.settingsValidationSchema),
    SettingsController.editPrivacyPolicy
);

settingsRouter.patch(
    "/update-privacy-policy/:id",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.settingsValidationSchema),
    SettingsController.editPrivacyPolicy
);

//terms and conditions — public read, admin-only write
settingsRouter.get(
    "/get-terms-and-conditions",
    SettingsController.getTermsConditions
);

settingsRouter.patch(
    "/update-terms-and-conditions",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.settingsValidationSchema),
    SettingsController.editTermsConditions
);

settingsRouter.patch(
    "/update-terms-and-conditions/:id",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.settingsValidationSchema),
    SettingsController.editTermsConditions
);

//faq routes — public read, admin-only write
settingsRouter.post(
    "/create-faq",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.faqValidationSchema),
    SettingsController.createFaq
);

settingsRouter.get(
    "/get-all-faq",
    SettingsController.getAllFaq
);

settingsRouter.patch(
    "/edit-faq/:id",
    auth(["Admin", "Super_Admin"]),
    validateRequest(SettingsValidations.editFaqValidationSchema),
    SettingsController.editFaq
);

settingsRouter.delete(
    "/delete-faq/:id",
    auth(["Admin", "Super_Admin"]),
    SettingsController.deleteFaq
);  


export default settingsRouter;