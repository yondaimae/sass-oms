'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponseProduct} from "@/server/catalog/applications/dto/product.dto";

// B2 — รายการแป้ง + ไส้ของร้าน (หน้า /settings/products — Server Component เรียกตรง)
export const productListAction = async () => {
    return withTrace(
        async (traceId): Promise<IResponseProduct[] | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_product');
            const {productListUseCase} = catalogContainer();
            return await productListUseCase.handle({workSpaceId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
