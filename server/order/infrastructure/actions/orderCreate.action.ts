'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {OrderClientInput, OrderCreateSchema} from "@/server/order/applications/dto/order.dto";
import {OrderProps} from "@/server/order/domain/entities/order.entity";

// B4 — บันทึกออเดอร์ใหม่ · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const orderCreateAction = async (command: OrderClientInput<typeof OrderCreateSchema>) => {
    return withTrace(
        async (traceId): Promise<OrderProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_order');
            const newCommand = await OrderCreateSchema.parseAsync({...command, workSpaceId});
            const {orderCreateUseCase} = orderContainer();
            const result = await orderCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
