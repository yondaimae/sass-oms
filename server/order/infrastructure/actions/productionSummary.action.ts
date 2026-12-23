'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {OrderClientInput, ProductionSummarySchema} from "@/server/order/applications/dto/order.dto";
import {IResponseProductionSummary} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator";

// B5 — แท็บ "ทำ": ยอดต่อแป้ง/ไส้ของวันส่งที่เลือก — สิทธิ์ view_production · อ่านอย่างเดียว (ไม่ revalidate)
export const productionSummaryAction = async (command: OrderClientInput<typeof ProductionSummarySchema>) => {
    return withTrace(
        async (traceId): Promise<IResponseProductionSummary | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_production');
            const newCommand = await ProductionSummarySchema.parseAsync({...command, workSpaceId});
            const {productionSummaryReadUseCase} = orderContainer();
            return await productionSummaryReadUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
