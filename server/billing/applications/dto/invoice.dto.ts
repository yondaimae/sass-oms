import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";
import {BillStatusSchema, IResponseInvoice} from "@/server/billing/applications/dto/billingCycle.dto";

export const InvoiceFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    billingCycleId: z.string().optional(),
    roomId: z.string().optional(),
    status: BillStatusSchema.optional(),
});
export const RequestListInvoiceSchema = RequestListSchema(InvoiceFilterSchema);
export type RequestListInvoiceCommand = z.infer<typeof RequestListInvoiceSchema>;

export interface IResponseListInvoice extends ResponseListCommand {
    data: IResponseInvoice[];
}
