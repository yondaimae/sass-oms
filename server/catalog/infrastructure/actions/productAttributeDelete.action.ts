'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {DeleteIdSchema} from "@/server/share/zod/schema";

// B2 — ลบ = soft delete · workSpaceId จาก context เสมอ
export const productAttributeDeleteAction = async (id: string) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_product');
            const validatedId = await DeleteIdSchema.parseAsync(id);
            const {productAttributeDeleteUseCase} = catalogContainer();
            const result = await productAttributeDeleteUseCase.handle({id: validatedId, workSpaceId}, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/products");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
