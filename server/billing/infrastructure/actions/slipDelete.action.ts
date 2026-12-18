'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {slipContainer} from "@/server/billing/di/slip.container";

export const slipDeleteAction = async (id: string) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_billing');
            const validatedId = await DeleteIdSchema.parseAsync(id);
            const {slipDeleteUseCase} = slipContainer();
            await slipDeleteUseCase.handle(validatedId, workSpaceId, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing/invoice");
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
