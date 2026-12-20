'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ProductProps} from "@/server/catalog/domain/entities/product.entity";
import {revalidatePath} from "next/cache";
import {ClientInput, ProductCreateSchema} from "@/server/catalog/applications/dto/product.dto";

// B2 — workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const productCreateAction = async (command: ClientInput<typeof ProductCreateSchema>) => {
    return withTrace(
        async (traceId): Promise<ProductProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_product');
            const newCommand = await ProductCreateSchema.parseAsync({...command, workSpaceId});
            const {productCreateUseCase} = catalogContainer();
            const result = await productCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/products");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
