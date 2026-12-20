'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {OrderClientInput, OrderUpdateSchema} from "@/server/order/applications/dto/order.dto";
import {OrderProps} from "@/server/order/domain/entities/order.entity";

// B4 — แก้ออเดอร์ค้าง (แทนแถวทั้งชุด) · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const orderUpdateAction = async (command: OrderClientInput<typeof OrderUpdateSchema>) => {
    return withTrace(
        async (traceId): Promise<OrderProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_order');
            const newCommand = await OrderUpdateSchema.parseAsync({...command, workSpaceId});
            const {orderUpdateUseCase} = orderContainer();
            const result = await orderUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
