import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {PLAN_PURCHASE_TEXT_MAX} from "./tenantPlanPurchase.dto";

export const TENANT_PLAN_PURCHASE_REVIEW_MAX_TAKE = 50;
// ขนาดหน้าของหน้า admin — อยู่ในโมดูลธรรมดา (ไม่ใช่ไฟล์ "use client") เพราะ Server Component ต้องอ่านเป็นค่าจริง
export const TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE = 20;

export const TenantPlanPurchaseReviewListSchema = z.object({
    status: z.enum(['PENDING', 'AWAITING_PAYMENT', 'APPROVED', 'REJECTED', 'CANCELED']).default('PENDING'),
    skip: z.number().int().min(0).default(0),
    take: z.number().int().min(1).max(TENANT_PLAN_PURCHASE_REVIEW_MAX_TAKE).default(TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE),
});
export type TenantPlanPurchaseReviewListCommand = z.infer<typeof TenantPlanPurchaseReviewListSchema>;

export const TenantPlanPurchaseApproveSchema = z.object({
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanPurchaseApproveCommand = z.infer<typeof TenantPlanPurchaseApproveSchema>;

export const TenantPlanPurchaseRejectSchema = z.object({
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
    reason: z.string().trim().min(1, MessageKeyMap.validate.required).max(PLAN_PURCHASE_TEXT_MAX, MessageKeyMap.validate.textMaxLength),
});
export type TenantPlanPurchaseRejectCommand = z.infer<typeof TenantPlanPurchaseRejectSchema>;
