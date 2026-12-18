import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

// รูปแบบกระดาษใบแจ้งหนี้ — presentation setting ล้วนๆ มีผลกับการพิมพ์รายงาน (/billing/report) เท่านั้น — ใบแจ้งหนี้ผู้เช่าเป็น A4 แนวตั้งเสมอ (docs/feature/billing/tenant-print-invoice.md D3)
// ดู docs/feature/billing/config-invoice.md
export const InvoiceOrientationSchema = z.enum(['PORTRAIT', 'LANDSCAPE']);

export const BillingConfigSchema = z.object({
    id: z.string().optional(),
    workSpaceId: z.string().optional(),
    cutoffDay: z.union([z.string(), z.number()]).pipe(
        z.coerce.number<string | number>().int(MessageKeyMap.validate.invalidNumber)
            .min(25, MessageKeyMap.validate.cutoffDayRange)
            .max(31, MessageKeyMap.validate.cutoffDayRange)
    ),
    invoiceOrientation: InvoiceOrientationSchema.optional(),
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});
export type BillingConfigCommand = z.infer<typeof BillingConfigSchema>;

export const BillingConfigUpdateSchema = BillingConfigSchema.extend({
    id: z.string().min(1, MessageKeyMap.validate.required),
});

export const BillingConfigFilterSchema = z.object({
    workSpaceId: z.string().min(1),
});
export const RequestListBillingConfigSchema = RequestListSchema(BillingConfigFilterSchema);
export type RequestListBillingConfigCommand = z.infer<typeof RequestListBillingConfigSchema>;

export interface IResponseListBillingConfig extends ResponseListCommand {
    data: BillingConfigCommand[];
}

// isLocked: true เมื่อพื้นที่นี้เคยออกรอบบิลไปแล้วอย่างน้อยหนึ่งครั้ง (มี BillingCycle อยู่จริง) — เปลี่ยน
// cutoffDay ตอนนี้จะทำให้ช่วงบิลของรอบที่ออกไปแล้วคลาดเคลื่อนย้อนหลัง จึงต้อง lock ไว้ (คำนวณโดย orchestrator เอง
// เพราะ repository ไม่รู้จัก BillingCycle)
export interface BillingConfigListItem extends BillingConfigCommand {
    isLocked: boolean;
}

export interface IResponseListBillingConfigWithLock extends ResponseListCommand {
    data: BillingConfigListItem[];
}

export const WorkSpaceIdSchema = z.string().min(1, MessageKeyMap.validate.required)
export type WorkSpaceIdCommand = z.infer<typeof WorkSpaceIdSchema>
