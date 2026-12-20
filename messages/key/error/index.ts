import {CommonErrorKey, errorCommonKey} from "./common";
import {AuthKeyError, authKeyError} from "./auth";
import {CompanyKeyError, companyKeyError} from "./company";
import {PdpaKeyError, pdpaKeyError} from "./pdpa";
import {MediaKeyError, mediaKeyError} from "./media";
import {RoleKeyError, roleKeyError} from "./role";
import {tokenKeyError, TokenKeyError} from "./token";
import {UserKeyError, userKeyError} from "./user";
import {CoverPageKeyError, coverPageKeyError} from "./coverPage";
import {TermAndConditionKeyError, termAndConditionKeyError} from "./termAndCondition";
import {SeoMetaDataKeyError, seoMetaDataKeyError} from "./seoMetaData";
import {TenantKeyError, tenantKeyError} from "./tenant";
import {PlatformAdminKeyError, platformAdminKeyError} from "./platformAdmin";
import {WorkSpaceKeyError, workSpacesKeyError} from "./workSpaces";
import {RoomErrorKey, roomKeyError} from "@/messages/key/error/room";
import {BillingKeyError, billingKeyError} from "@/messages/key/error/billing";
import {MeterKeyError, meterKeyError} from "@/messages/key/error/meter";
import {StorageKeyError, storageKeyError} from "@/messages/key/error/storage";
import {EmailKeyError, emailKeyError} from "@/messages/key/error/email";
import {CatalogKeyError, catalogKeyError} from "@/messages/key/error/catalog";
import {OrderKeyError, orderKeyError} from "@/messages/key/error/order";

export const errorKey = {
    ...errorCommonKey,
    ...authKeyError,
    ...companyKeyError,
    ...pdpaKeyError,
    ...termAndConditionKeyError,
    ...mediaKeyError,
    ...roleKeyError,
    ...tokenKeyError,
    ...userKeyError,
    ...coverPageKeyError,
    ...seoMetaDataKeyError,
    ...tenantKeyError,
    ...platformAdminKeyError,
    ...workSpacesKeyError,
    ...roomKeyError,
    ...billingKeyError,
    ...meterKeyError,
    ...storageKeyError,
    ...emailKeyError,
    ...catalogKeyError,
    ...orderKeyError
} as const

export type ErrorKey =
    | CommonErrorKey
    | AuthKeyError
    | CompanyKeyError
    | PdpaKeyError
    | TermAndConditionKeyError
    | MediaKeyError
    | RoleKeyError
    | TokenKeyError
    | UserKeyError
    | CoverPageKeyError
    | SeoMetaDataKeyError
    | TenantKeyError
    | PlatformAdminKeyError
    | WorkSpaceKeyError
    | RoomErrorKey
    | BillingKeyError
    | MeterKeyError
    | StorageKeyError
    | EmailKeyError
    | CatalogKeyError
    | OrderKeyError
