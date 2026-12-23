'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {OrderClientInput, OrderTargetSchema} from "@/server/order/applications/dto/order.dto";

// B6 — กด "เสร็จแล้ว" (PENDING → DONE — สิทธิ์ change_packing) · หายจาก / /production /packing · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const orderDoneAction = async (command: OrderClientInput<typeof OrderTargetSchema>) => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_packing');
            const newCommand = await OrderTargetSchema.parseAsync({...command, workSpaceId});
            const {orderDoneUseCase} = orderContainer();
            await orderDoneUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/");
            revalidatePath("/production");
            revalidatePath("/packing");
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
