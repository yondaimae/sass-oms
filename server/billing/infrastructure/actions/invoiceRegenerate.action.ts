'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {InvoiceRegenerateCommand, InvoiceRegenerateSchema} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";

export const invoiceRegenerateAction = async (command: InvoiceRegenerateCommand) => {
    return withTrace(
        async (traceId): Promise<IResponseBillingCycle | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const newCommand = await InvoiceRegenerateSchema.parseAsync({...command, workSpaceId});
            const {invoiceRegenerateUseCase} = invoiceContainer();
            const result = await invoiceRegenerateUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
