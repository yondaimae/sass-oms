import {authError} from "./auth";
import {companyError} from "./company";
import {pdpaError} from "./pdpa";
import {roleError} from "./role";
import {uploadError} from "./upload";
import {mediaError} from "./media";
import {tokenError} from "./token";
import {userError} from "./user";
import {commonError} from "./common";
import {coverPageError} from "./coverPage";
import {termAndConditionError} from "./termAndCondition";
import {seoMetaDataError} from "./seoMetaData";
import {tenantError} from "./tenant";
import {platformAdminError} from "./platformAdmin";
import {workSpacesError} from "./workSpaces";
import {roomError} from "./room";
import {billingError} from "./billing";
import {meterError} from "./meter";
import {storageError} from "./storage";
import {emailError} from "./email";
import {catalogError} from "./catalog";
import {orderError} from "./order";

export const error = {
    common: commonError,
    auth: authError,
    company: companyError,
    pdpa: pdpaError,
    termAndCondition: termAndConditionError,
    role: roleError,
    upload: uploadError,
    media: mediaError,
    token: tokenError,
    users: userError,
    coverPage: coverPageError,
    seoMetaData: seoMetaDataError,
    tenant: tenantError,
    platformAdmin: platformAdminError,
    workSpace: workSpacesError,
    room: roomError,
    billing: billingError,
    meter: meterError,
    storage: storageError,
    email: emailError,
    catalog: catalogError,
    order: orderError,
};
