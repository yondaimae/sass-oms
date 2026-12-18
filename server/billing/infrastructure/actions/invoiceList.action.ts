'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {RequestListInvoiceCommand, RequestListInvoiceSchema} from "@/server/billing/applications/dto/invoice.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const invoiceListAction = async (command: ClientListRequest<RequestListInvoiceCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await RequestListInvoiceSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {invoiceListUseCase} = invoiceContainer();
            return await invoiceListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
