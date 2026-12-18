'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";

export const billingConfigDeleteAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_setting');
            const newCommand = await DeleteIdSchema.parseAsync(command);
            const {billingConfigDeleteUseCase} = BillingConfigContainer();
            await billingConfigDeleteUseCase.handle(newCommand, workSpaceId, traceId, {ip, userAgent});
            revalidatePath("/settings/billing-config");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
