'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {InvoiceItemReviseCommand, InvoiceItemReviseSchema} from "@/server/billing/applications/dto/invoiceItemRevise.dto";
import {ResponseError} from "@/server/share/dto/share.dto";
import {InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";

export const invoiceItemReviseAction = async (command: InvoiceItemReviseCommand) => {
    return withTrace(
        async (traceId): Promise<InvoiceProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const newCommand = await InvoiceItemReviseSchema.parseAsync(command);
            const {invoiceItemReviseUseCase} = invoiceContainer();
            const result = await invoiceItemReviseUseCase.handle(newCommand, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
