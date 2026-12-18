import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const SlipCreateSchema = z.object({
    invoiceId: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    amount: z.coerce.number({error: MessageKeyMap.validate.required}).positive(),
    paymentDate: z.coerce.date({error: MessageKeyMap.validate.required}),
    note: z.string().optional(),
    slipPath: z.string().min(1, MessageKeyMap.validate.required),
    // ไม่รับ bucket จาก client — server ใช้ SLIP_BUCKET เสมอ (docs/fix/storage/storage-path-ownership.md)
});
export type SlipCreateCommand = z.infer<typeof SlipCreateSchema>;

export const SlipUpdateSchema = z.object({
    id: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    amount: z.coerce.number().positive().optional(),
    paymentDate: z.coerce.date().optional(),
    note: z.string().optional(),
    slipPath: z.string().optional(),
});
export type SlipUpdateCommand = z.infer<typeof SlipUpdateSchema>;

export const SlipFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    invoiceId: z.string().optional(),
});
export const RequestListSlipSchema = RequestListSchema(SlipFilterSchema);
export type RequestListSlipCommand = z.infer<typeof RequestListSlipSchema>;

export interface IResponseSlip {
    id?: string;
    invoiceId: string;
    amount: number;
    paymentDate: Date;
    slipUrl: string;
    note?: string | null;
    createdAt?: Date;
}

export interface IResponseListSlip extends ResponseListCommand {
    data: IResponseSlip[];
}
