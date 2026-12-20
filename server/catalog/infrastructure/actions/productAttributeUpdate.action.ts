'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ProductAttributeProps} from "@/server/catalog/domain/entities/productAttribute.entity";
import {revalidatePath} from "next/cache";
import {ClientInput, ProductAttributeUpdateSchema} from "@/server/catalog/applications/dto/product.dto";

// B2 — workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const productAttributeUpdateAction = async (command: ClientInput<typeof ProductAttributeUpdateSchema>) => {
    return withTrace(
        async (traceId): Promise<ProductAttributeProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_product');
            const newCommand = await ProductAttributeUpdateSchema.parseAsync({...command, workSpaceId});
            const {productAttributeUpdateUseCase} = catalogContainer();
            const result = await productAttributeUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/products");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
