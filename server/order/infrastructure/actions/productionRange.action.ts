'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {OrderClientInput, ProductionRangeSchema} from "@/server/order/applications/dto/order.dto";
import {IResponseProductionRange} from "@/server/order/applications/production-range-read/productionRangeRead.orchestrator";

// B8 — "คำนวณยอดที่ต้องทำ" ตามช่วงวันส่ง — สิทธิ์ view_production · อ่านอย่างเดียว (ไม่ revalidate · ไม่ cache)
export const productionRangeAction = async (command: OrderClientInput<typeof ProductionRangeSchema>) => {
    return withTrace(
        async (traceId): Promise<IResponseProductionRange | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_production');
            const newCommand = await ProductionRangeSchema.parseAsync({...command, workSpaceId});
            const {productionRangeReadUseCase} = orderContainer();
            return await productionRangeReadUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
