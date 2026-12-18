'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {ResponseError} from "@/server/share/dto/share.dto";
import {
    IResponseListRoomSubscriptionWithLock,
    RequestListRoomSubscriptionSchema
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";
import {
    IResponseListUtilitySetting,
    RequestListUtilitySettingSchema
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";
import {
    IResponseListPaymentMethod,
    RequestListPaymentMethodSchema
} from "@/server/billing/applications/dto/paymentMethod.dto";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";
import {InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";
import {IMeterRecordListItem} from "@/server/billing/domain/contracts/meterRecord.repository";
import {billingStaticDataContainer} from "@/server/billing/di/billingStaticData.container";

// รวม 5 read ของหน้า /billing เป็น 1 request — resolve auth ครั้งเดียวแทนที่จะให้แต่ละ action resolve
// เอง (แต่ละครั้งทำ Supabase getUser() + 2 DB query) ดู docs/feature/billing/aggregate-billing-page-static-reads.md
export interface IResponseBillingStaticData {
    roomSubscriptions: IResponseListRoomSubscriptionWithLock | null;
    utilitySettings: IResponseListUtilitySetting | null;
    paymentMethods: IResponseListPaymentMethod | null;
    billingConfig: { cutOffDay: number; invoiceOrientation: InvoiceOrientationType } | null;
    meterRecords: { data: IMeterRecordListItem[]; total: number } | null;
}

// UseCase.handle() ทุกตัวประกาศ return type เป็น union กับ ResponseError ไว้เผื่อ (แม้ implementation จริง
// จะ throw เสมอตอน error ไม่เคย return ResponseError) — ต้องกรองเคสนี้ทิ้งเป็น null เหมือนกับ rejected
// promise เพื่อไม่ให้ type ของ field ที่ return หลุด ResponseError ออกไปให้ page.tsx ใช้ .data ไม่ได้
const settledOrNull = <T>(result: PromiseSettledResult<T | ResponseError>): T | null => {
    if (result.status !== 'fulfilled') return null;
    return isResponseError(result.value) ? null : result.value;
};

export const billingStaticDataReadAction = async (): Promise<IResponseBillingStaticData | ResponseError> => {
    return withTrace(
        async (traceId): Promise<IResponseBillingStaticData | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const audit = {ip, userAgent, actorId};

            const [roomSubResult, utilityResult, paymentMethodResult, billingConfigResult, meterResult] =
                await Promise.allSettled([
                    RequestListRoomSubscriptionSchema
                        .parseAsync({skip: 0, take: 1000, filter: {workSpaceId}})
                        .then((cmd) => roomSubscriptionContainer().roomSubscriptionListUseCase.handle(cmd, traceId, audit)),
                    RequestListUtilitySettingSchema
                        .parseAsync({skip: 0, take: 100, filter: {workSpaceId}})
                        .then((cmd) => utilitySettingContainer().utilitySettingListUseCase.handle(cmd, traceId, audit)),
                    RequestListPaymentMethodSchema
                        .parseAsync({skip: 0, take: 1000, filter: {workSpaceId}})
                        .then((cmd) => paymentMethodContainer().paymentMethodListUseCase.handle(cmd, traceId, audit)),
                    BillingConfigContainer().billingConfigReadUseCase.handle(workSpaceId, traceId, audit),
                    billingStaticDataContainer().meterRecordListRepository.list({skip: 0, take: 1000, workSpaceId}),
                ]);

            return {
                roomSubscriptions: settledOrNull(roomSubResult),
                utilitySettings: settledOrNull(utilityResult),
                paymentMethods: settledOrNull(paymentMethodResult),
                billingConfig: settledOrNull(billingConfigResult),
                meterRecords: settledOrNull(meterResult),
            };
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
