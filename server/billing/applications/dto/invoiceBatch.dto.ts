import {z} from "zod";

export const InvoiceBatchCreateSchema = z.object({
    workSpaceId: z.string().optional(),
    cycleMonth: z.coerce.number().int().min(1).max(12),
    cycleYear: z.coerce.number().int(),
    roomIds: z.array(z.string()).min(1).max(100),
});
export type InvoiceBatchCreateCommand = z.infer<typeof InvoiceBatchCreateSchema>;

export const InvoiceDeleteSchema = z.object({
    workSpaceId: z.string().optional(),
    id: z.string(),
});
export type InvoiceDeleteCommand = z.infer<typeof InvoiceDeleteSchema>;

export const InvoiceRegenerateSchema = z.object({
    workSpaceId: z.string().optional(),
    billingCycleId: z.string(),
    roomId: z.string(),
});
export type InvoiceRegenerateCommand = z.infer<typeof InvoiceRegenerateSchema>;
