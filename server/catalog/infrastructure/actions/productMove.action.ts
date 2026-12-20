'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput, ProductMoveSchema} from "@/server/catalog/applications/dto/product.dto";

// B2 — workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const productMoveAction = async (command: ClientInput<typeof ProductMoveSchema>) => {
    return withTrace(
        async (traceId): Promise<{ id: string; changed: number } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_product');
            const newCommand = await ProductMoveSchema.parseAsync({...command, workSpaceId});
            const {productMoveUseCase} = catalogContainer();
            const result = await productMoveUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/products");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
