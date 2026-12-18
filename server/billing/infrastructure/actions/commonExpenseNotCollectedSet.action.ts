'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {commonExpenseContainer} from "@/server/billing/di/commonExpense.container";
import {CommonExpenseNotCollectedSetSchema} from "@/server/billing/applications/dto/commonExpense.dto";

// APP-04a — "หอนี้ไม่เก็บค่าส่วนกลาง" (ไม่รับ input จาก client — workspace/actor มาจาก context เสมอ)
export const commonExpenseNotCollectedSetAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const command = await CommonExpenseNotCollectedSetSchema.parseAsync({workSpaceId, actorId});
            const {commonExpenseNotCollectedSetUseCase} = commonExpenseContainer();
            await commonExpenseNotCollectedSetUseCase.handle(command, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/common-expenses");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
