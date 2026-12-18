'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {InvoiceBatchCreateCommand, InvoiceBatchCreateSchema} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";

export const invoiceBatchCreateAction = async (command: InvoiceBatchCreateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_billing');
            const newCommand = await InvoiceBatchCreateSchema.parseAsync({...command, workSpaceId});
            const {invoiceBatchCreateUseCase} = invoiceContainer();
            const result = await invoiceBatchCreateUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
