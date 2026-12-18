'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand, ResponseError} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";

export const billingCycleMarkPaidAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const id = await DeleteIdSchema.parseAsync(command);
            const {billingCycleMarkPaidUseCase} = billingContainer();
            await billingCycleMarkPaidUseCase.handle(id, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
