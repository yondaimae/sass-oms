import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const PLAN_PURCHASE_TEXT_MAX = 500;

// APP-18 — ออกใบสั่งซื้อ: client ส่งได้แค่ planId (ยอด/ส่วนลด/วันหมดอายุคำนวณฝั่ง server ทั้งหมด)
export const TenantPlanPurchaseSchema = z.object({
    workSpaceId: z.string().optional(),
    planId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanPurchaseCommand = z.infer<typeof TenantPlanPurchaseSchema>;

// ราคาก่อนซื้อ — planId ลง Prisma where ตรงๆ ต้องเป็น string เท่านั้น (object อย่าง {not: ''} จะกลายเป็น filter)
export const TenantPlanQuoteSchema = z.object({
    planId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanQuoteCommand = z.infer<typeof TenantPlanQuoteSchema>;

// แนบสลิปเข้าใบ — bucket ไม่ได้รับจาก client server ใช้ PLATFORM_SLIP_BUCKET เสมอ (ดู TenantPlanPurchaseSlipAttachOrchestrator)
export const TenantPlanPurchaseSlipAttachSchema = z.object({
    workSpaceId: z.string().optional(),
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
    slipPath: z.string().min(1, MessageKeyMap.validate.required),
    // เพดานความยาว — ไปอยู่ใน DB, หน้าแอดมิน และอีเมลแจ้งเตือน (security review #3)
    note: z.string().trim().max(PLAN_PURCHASE_TEXT_MAX, MessageKeyMap.validate.textMaxLength).optional(),
});
export type TenantPlanPurchaseSlipAttachCommand = z.infer<typeof TenantPlanPurchaseSlipAttachSchema>;

export const TenantPlanPurchaseReadSchema = z.object({
    workSpaceId: z.string().optional(),
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanPurchaseReadCommand = z.infer<typeof TenantPlanPurchaseReadSchema>;
