'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";

export const invoiceMarkPaidAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const id = await DeleteIdSchema.parseAsync(command);
            const {invoiceMarkPaidUseCase} = invoiceContainer();
            await invoiceMarkPaidUseCase.handle(id, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing/invoice");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
