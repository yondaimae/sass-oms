'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";

export const paymentMethodDeleteAction = async (id: string) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_setting');
            const validatedId = await DeleteIdSchema.parseAsync(id);
            const {paymentMethodDeleteUseCase} = paymentMethodContainer();
            await paymentMethodDeleteUseCase.handle(validatedId, workSpaceId, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/payment-methods");
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
