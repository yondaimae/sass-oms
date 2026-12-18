import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const AdjustmentTypeSchema = z.enum(['DISCOUNT', 'SURCHARGE']);

export const YearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, MessageKeyMap.validate.invalidFormat);

const AdjustmentBaseSchema = z.object({
    id: z.string().optional(),
    roomId: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().gt(0, MessageKeyMap.validate.amountIsPositive)),
    type: AdjustmentTypeSchema,
    startMonth: YearMonthSchema,
    endMonth: YearMonthSchema.default('9999-12'),
    // ไม่รับ previousId/referenceId จาก client — lineage กำหนดโดย server เท่านั้น (เดิมเคยรับ previousId สำหรับ
    // shrink-then-create แต่ไม่มี UI ใช้และเปิดช่องให้ชี้ไปแถวของ workspace อื่นได้ ดู
    // docs/fix/billing/adjustment-previous-id-unvalidated.md)
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});

const withPeriodRefine = <T extends z.ZodType<{startMonth: string; endMonth: string}>>(schema: T) => schema.refine(
    (data) => data.startMonth <= data.endMonth,
    {message: MessageKeyMap.validate.adjustmentPeriodInvalid, path: ['endMonth']},
);

export const AdjustmentSchema = withPeriodRefine(AdjustmentBaseSchema);
export type AdjustmentCommand = z.infer<typeof AdjustmentBaseSchema>;

export const AdjustmentUpdateSchema = withPeriodRefine(AdjustmentBaseSchema.extend({
    id: z.string().min(1, MessageKeyMap.validate.required),
}));

export const AdjustmentFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    roomId: z.string().optional(),
    type: AdjustmentTypeSchema.optional(),
});
export const RequestListAdjustmentSchema = RequestListSchema(AdjustmentFilterSchema);
export type RequestListAdjustmentCommand = z.infer<typeof RequestListAdjustmentSchema>;

// repository-level response — ไม่มี lockedUntilMonth (เป็นเรื่องของ orchestrator ที่ต้องคำนวณผ่าน
// AdjustmentEditableGuardService ไม่ใช่ของ repository)
export interface IResponseListAdjustment extends ResponseListCommand {
    data: AdjustmentCommand[];
}

export interface AdjustmentListItem extends AdjustmentCommand {
    // เดือนล่าสุดที่ถูก invoice ไปแล้วใน [startMonth, endMonth] ของแถวนี้ — null ถ้ายังไม่มีเดือนไหนถูก invoice เลย
    // (แก้ไข/ลบตรงได้อิสระ) ใช้ขับ split-aware lock UI ที่ /settings/adjustment (ดู
    // docs/feature/billing/edit-invoice-adjustment.md ข้อ 5.4)
    lockedUntilMonth: string | null;
}

// orchestrator/usecase/action-level response (มี lockedUntilMonth ต่อแถว)
export interface IResponseListAdjustmentWithLock extends ResponseListCommand {
    data: AdjustmentListItem[];
}
