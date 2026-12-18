import {z} from "zod";
import {MessageKeyMap} from "@/messages";

const DecimalInputSchema = z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>());

export const MeterReviseInputSchema = z.object({
    newPrevReading: DecimalInputSchema,
    newCurrReading: DecimalInputSchema,
}).refine((data) => data.newCurrReading >= data.newPrevReading, {
    message: MessageKeyMap.error.currReadingLessThanPrevious,
    path: ['newCurrReading'],
});

export type MeterReviseInput = z.infer<typeof MeterReviseInputSchema>;

export const MeterCreateTypeSchema = z.enum(['ELECTRIC', 'WATER']);

// ไม่มี unitPrice ในนี้โดยตั้งใจ — ราคาต่อหน่วย resolve จาก UtilitySetting ฝั่ง meter domain เสมอ ไม่ใช่
// input ที่ผู้ใช้กรอกเอง (ดู MeterRecordCreateForInvoiceOrchestrator)
export const MeterCreateInputSchema = z.object({
    type: MeterCreateTypeSchema,
    prevReading: DecimalInputSchema,
    currReading: DecimalInputSchema,
}).refine((data) => data.currReading >= data.prevReading, {
    message: MessageKeyMap.error.currReadingLessThanPrevious,
    path: ['currReading'],
});

export type MeterCreateInput = z.infer<typeof MeterCreateInputSchema>;

export const AdjustmentTypeReviseSchema = z.enum(['DISCOUNT', 'SURCHARGE']);

export const AdjustmentReviseInputSchema = z.object({
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: DecimalInputSchema,
    type: AdjustmentTypeReviseSchema,
});

export type AdjustmentReviseInput = z.infer<typeof AdjustmentReviseInputSchema>;

export const SpecialChargeReviseInputSchema = z.object({
    description: z.string().min(1, MessageKeyMap.validate.required),
    amount: DecimalInputSchema,
});

export type SpecialChargeReviseInput = z.infer<typeof SpecialChargeReviseInputSchema>;

// เพิ่มจากบิล (op: 'create') — ชื่อซ้ำกับรายการที่ห้องมีอยู่แล้วถูกปฏิเสธที่ strategy
export const RoomSubscriptionCreateInputSchema = z.object({
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: DecimalInputSchema,
});

export type RoomSubscriptionCreateInput = z.infer<typeof RoomSubscriptionCreateInputSchema>;

// แก้จากบิล (op: 'update') — แก้ได้แค่ราคา ชื่อเป็น key ของกลุ่มในหน้า Settings จึง .strict() ให้ส่งชื่อมา = error
// แทนการ ignore เงียบๆ ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
export const RoomSubscriptionReviseInputSchema = z.object({
    amount: DecimalInputSchema,
}).strict();

export type RoomSubscriptionReviseInput = z.infer<typeof RoomSubscriptionReviseInputSchema>;

export const ItemCategorySchema = z.enum(['BASE_RENT', 'COMMON_EXPENSE', 'UTILITY', 'SUBSCRIPTION', 'ADJUSTMENT', 'SPECIAL_CHARGE']);

// input รับได้ทุก shape ที่ระดับนี้ (z.unknown()) เพราะ command ไม่ส่ง category มาให้ update/delete
// (orchestrator derive category จาก InvoiceItem ที่โหลดมาแล้ว) — แต่ละ strategy เป็นคน .parse() input ของตัวเอง
// create ต้องส่ง category มาด้วยเพราะยังไม่มี InvoiceItem ให้ derive จาก
const InvoiceItemReviseItemSchema = z.discriminatedUnion('op', [
    z.object({
        op: z.literal('update'),
        invoiceItemId: z.string().min(1, MessageKeyMap.validate.required),
        input: z.unknown(),
    }),
    z.object({
        op: z.literal('delete'),
        invoiceItemId: z.string().min(1, MessageKeyMap.validate.required),
        // ใช้เฉพาะ SPECIAL_CHARGE ('waive'/'defer', ไม่ส่ง = waive) และ SUBSCRIPTION
        // ('removeFromBill'/'cancelSubscription', ไม่ส่ง = removeFromBill) — ADJUSTMENT/METER ignore ค่านี้
        // ดู docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.1 และ
        // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.3/4.5
        intent: z.enum(['waive', 'defer', 'removeFromBill', 'cancelSubscription']).optional(),
    }),
    z.object({
        op: z.literal('create'),
        category: ItemCategorySchema,
        input: z.unknown(),
    }),
]);

export const InvoiceItemReviseSchema = z.object({
    invoiceId: z.string().min(1, MessageKeyMap.validate.required),
    reason: z.string().min(1, MessageKeyMap.validate.required),
    items: z.array(InvoiceItemReviseItemSchema).min(1),
});

export type InvoiceItemReviseCommand = z.infer<typeof InvoiceItemReviseSchema>;
export type InvoiceItemReviseItem = z.infer<typeof InvoiceItemReviseItemSchema>;
