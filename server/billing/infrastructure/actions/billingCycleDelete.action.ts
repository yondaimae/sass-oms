'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";

export const billingCycleDeleteAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_billing');
            const id = await DeleteIdSchema.parseAsync(command);
            const {billingCycleDeleteUseCase} = billingContainer();
            await billingCycleDeleteUseCase.handle(id, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing");
            revalidatePath("/meter-record");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
