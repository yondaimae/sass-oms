'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";
import {PaymentSetupSkipSchema} from "@/server/billing/applications/dto/paymentMethod.dto";

// K9-1 — "ข้ามไปก่อน ใส่ทีหลังได้" ที่ขั้นช่องทางชำระเงิน (ไม่รับ input จาก client — workspace/actor มาจาก context เสมอ)
// permission เดียวกับ "หอนี้ไม่เก็บค่าส่วนกลาง" — ดู docs/keen/k9-onboarding-skip-payment-plan.md
export const paymentSetupSkipAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const command = await PaymentSetupSkipSchema.parseAsync({workSpaceId, actorId});
            const {paymentSetupSkipUseCase} = paymentMethodContainer();
            await paymentSetupSkipUseCase.handle(command, traceId, {ip, userAgent, actorId});
            // checklist อยู่ใน layout ของ /settings และ dashboard — ล้างทั้ง layout ให้ redirect ไปขั้นถัดไปเห็นค่าใหม่
            revalidatePath("/settings", "layout");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
