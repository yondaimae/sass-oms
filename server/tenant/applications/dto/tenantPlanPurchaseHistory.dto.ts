import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const TENANT_PLAN_PURCHASE_HISTORY_MAX_TAKE = 50;
// ขนาดหน้าของประวัติ — อยู่ในโมดูลธรรมดา (ไม่ใช่ไฟล์ "use client") เพราะ Server Component ต้องอ่านเป็นค่าจริง
export const TENANT_PLAN_PURCHASE_HISTORY_PAGE_SIZE = 10;

export const TenantPlanPurchaseHistoryListSchema = z.object({
    workSpaceId: z.string().optional(),
    skip: z.number().int().min(0).default(0),
    take: z.number().int().min(1).max(TENANT_PLAN_PURCHASE_HISTORY_MAX_TAKE).default(TENANT_PLAN_PURCHASE_HISTORY_PAGE_SIZE),
});
export type TenantPlanPurchaseHistoryListCommand = z.input<typeof TenantPlanPurchaseHistoryListSchema>;

// ใช้ทั้งยกเลิกและเปิดดูสลิป — client ส่งแค่ purchaseId, workSpaceId มาจาก session เสมอ
export const TenantPlanPurchaseTargetSchema = z.object({
    workSpaceId: z.string().optional(),
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanPurchaseTargetCommand = z.infer<typeof TenantPlanPurchaseTargetSchema>;
