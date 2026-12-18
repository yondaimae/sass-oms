import {z} from "zod";
import {IResponseInvoice} from "@/server/billing/applications/dto/billingCycle.dto";

export const InvoicePreviewSchema = z.object({
    workSpaceId: z.string().optional(),
    roomId: z.string(),
    month: z.coerce.number().int().min(1).max(12),
    year: z.coerce.number().int(),
});
export type InvoicePreviewCommand = z.infer<typeof InvoicePreviewSchema>;

export type InvoicePreviewMode = 'FINALIZED' | 'LIVE_PREVIEW';

export interface IResponseInvoicePreview {
    mode: InvoicePreviewMode;
    invoice: IResponseInvoice;
}
