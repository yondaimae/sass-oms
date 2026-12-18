'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {InvoiceDeleteCommand, InvoiceDeleteSchema} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// ลบบิลร่างของห้องเดียว — docs/fix/billing/draft-bill-delete-and-recreate.md
export const invoiceDeleteAction = async (command: InvoiceDeleteCommand) => {
    return withTrace(
        async (traceId): Promise<{ cycleDeleted: boolean } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_billing');
            const newCommand = await InvoiceDeleteSchema.parseAsync({...command, workSpaceId});
            const {invoiceDeleteUseCase} = invoiceContainer();
            const result = await invoiceDeleteUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
            revalidatePath('/meter-record');
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
