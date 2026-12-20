'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponseOrderPage, OrderClientInput, OrderPageSchema} from "@/server/order/applications/dto/order.dto";

// B4 — หน้า / (กรอกออเดอร์): รายการค้าง/ยกเลิกแล้ว + ตัวเลือกของฟอร์ม — สิทธิ์ view_order ตัวเดียว (ไม่ต้องมี view_product/view_preset)
export const orderPageAction = async (command: OrderClientInput<typeof OrderPageSchema>) => {
    return withTrace(
        async (traceId): Promise<IResponseOrderPage | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_order');
            const newCommand = await OrderPageSchema.parseAsync({...command, workSpaceId});
            const {orderPageReadUseCase} = orderContainer();
            return await orderPageReadUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
