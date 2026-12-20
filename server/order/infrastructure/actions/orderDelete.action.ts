'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {OrderClientInput, OrderTargetSchema} from "@/server/order/applications/dto/order.dto";

// B4 — ลบถาวรออเดอร์ที่ยกเลิกแล้ว (กติกา 9b — สิทธิ์ delete_order) · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const orderDeleteAction = async (command: OrderClientInput<typeof OrderTargetSchema>) => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_order');
            const newCommand = await OrderTargetSchema.parseAsync({...command, workSpaceId});
            const {orderDeleteUseCase} = orderContainer();
            await orderDeleteUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/");
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
