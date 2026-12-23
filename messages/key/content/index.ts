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
import {ContentPackTypePageKey, contentPackTypePageKey} from "./packTypePage";
import {ContentPresetPageKey, contentPresetPageKey} from "./presetPage";
import {ContentOrderEntryPageKey, contentOrderEntryPageKey} from "./orderEntryPage";
import {ContentProductionPageKey, contentProductionPageKey} from "./productionPage";
import {ContentPackingPageKey, contentPackingPageKey} from "./packingPage";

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
    ...contentProductPageKey,
    ...contentPackTypePageKey,
    ...contentPresetPageKey,
    ...contentOrderEntryPageKey,
    ...contentProductionPageKey,
    ...contentPackingPageKey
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
    | ContentProductPageKey
    | ContentPackTypePageKey
    | ContentPresetPageKey
    | ContentOrderEntryPageKey
    | ContentProductionPageKey
    | ContentPackingPageKey;
