'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {InvoicePreviewCommand, InvoicePreviewSchema} from "@/server/billing/applications/dto/invoicePreview.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";

export const invoicePreviewAction = async (command: InvoicePreviewCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await InvoicePreviewSchema.parseAsync({...command, workSpaceId});
            const {invoicePreviewUseCase} = invoiceContainer();
            return await invoicePreviewUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
