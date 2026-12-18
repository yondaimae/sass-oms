import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const SpecialChargeSchema = z.object({
    id: z.string().optional(),
    roomId: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    description: z.string().min(1, MessageKeyMap.validate.required),
    amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>()),
    isPaid: z.boolean().default(false),
    occurredAt: z.coerce.date().optional(),
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});
export type SpecialChargeCommand = z.infer<typeof SpecialChargeSchema>;

export const SpecialChargeUpdateSchema = SpecialChargeSchema.extend({
    id: z.string().min(1, MessageKeyMap.validate.required),
});

export const SpecialChargeFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    roomId: z.string().optional(),
    isPaid: z.boolean().optional(),
});
export const RequestListSpecialChargeSchema = RequestListSchema(SpecialChargeFilterSchema);
export type RequestListSpecialChargeCommand = z.infer<typeof RequestListSpecialChargeSchema>;

export interface IResponseListSpecialCharge extends ResponseListCommand {
    data: SpecialChargeCommand[];
}

// orchestrator/usecase-level เท่านั้น — isLocked เป็น field ที่ SpecialChargeEditableGuardService คำนวณ
// (binary lock ตาม occurredAt) ไม่ใช่ field ที่ repository.list() คืนได้เอง (เหมือน AdjustmentListItem)
export interface SpecialChargeListItem extends SpecialChargeCommand {
    isLocked: boolean;
}

export interface IResponseListSpecialChargeWithLock extends ResponseListCommand {
    data: SpecialChargeListItem[];
}
