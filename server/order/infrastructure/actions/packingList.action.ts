'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {orderContainer} from "@/server/order/di/order.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponsePackingList} from "@/server/order/applications/packing-list-read/packingListRead.orchestrator";

// B6 — แท็บ "แพ็ก": ออเดอร์ค้างทีละใบ — สิทธิ์ view_packing · อ่านอย่างเดียว (ไม่ revalidate) · workSpaceId จาก context เสมอ
export const packingListAction = async (_command: Record<string, never> = {}) => {
    return withTrace(
        async (traceId): Promise<IResponsePackingList | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_packing');
            const {packingListReadUseCase} = orderContainer();
            return await packingListReadUseCase.handle({workSpaceId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
