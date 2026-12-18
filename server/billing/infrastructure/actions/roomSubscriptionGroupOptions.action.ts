'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";
import {RoomSubscriptionGroupOption} from "@/server/billing/applications/dto/roomSubscription.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

// ใช้เฉพาะ modal แก้ไขบิล (เลือกกลุ่มค่าบริการเสริมที่มีอยู่) จึง gate ด้วย change_billing แบบเดียวกับ invoiceItemReviseAction
// — roomSubscriptionListAction gate view_setting ซึ่ง role ที่แก้บิลได้อาจไม่มี
// ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
export const roomSubscriptionGroupOptionsAction = async () => {
    return withTrace(
        async (traceId): Promise<RoomSubscriptionGroupOption[] | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const {roomSubscriptionGroupOptionsUseCase} = roomSubscriptionContainer();
            return await roomSubscriptionGroupOptionsUseCase.handle({workSpaceId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
