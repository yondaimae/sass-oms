import {ContentCommonKey, contentCommonKey} from "./common";
import {ContentEmailKey, contentEmailKey} from "./email";
import {ContentNavKey, contentNavKey} from "./nav";
import {ContentPlanKey, contentPlanKey} from "./plan";
import {ContentSetupKey, contentSetupKey} from "./setup";
import {ContentPaymentKey, contentPaymentKey} from "./payment";
import {ContentOrderKey, contentOrderKey} from "./order";
import {ContentReceiptKey, contentReceiptKey} from "./receipt";
import {ContentPaymentMethodPageKey, contentPaymentMethodPageKey} from "./paymentMethodPage";
import {ContentProductPageKey, contentProductPageKey} from "./productPage";

export const contentKey = {
    ...contentCommonKey,
    ...contentEmailKey,
    ...contentNavKey,
    ...contentPlanKey,
    ...contentSetupKey,
    ...contentPaymentKey,
    ...contentOrderKey,
    ...contentReceiptKey,
    ...contentPaymentMethodPageKey,
    ...contentProductPageKey
} as const
export type ContentKey =
    | ContentCommonKey
    | ContentEmailKey
    | ContentNavKey
    | ContentPlanKey
    | ContentSetupKey
    | ContentPaymentKey
    | ContentOrderKey
    | ContentReceiptKey
    | ContentPaymentMethodPageKey
    | ContentProductPageKey;
