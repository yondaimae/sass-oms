import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {PLAN_PURCHASE_TEXT_MAX} from "./tenantPlanPurchase.dto";

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
export const TenantPlanReceiptReadSchema = z.object({
    workSpaceId: z.string().optional(),
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanReceiptReadInput = z.infer<typeof TenantPlanReceiptReadSchema>;

export const TenantPlanReceiptAdminListSchema = z.object({
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanReceiptAdminListInput = z.infer<typeof TenantPlanReceiptAdminListSchema>;

// Rule D — void ต้องมีเหตุผลเสมอ
export const TenantPlanReceiptVoidSchema = z.object({
    receiptId: z.string().min(1, MessageKeyMap.validate.required),
    reason: z.string().trim().min(1, MessageKeyMap.validate.required).max(PLAN_PURCHASE_TEXT_MAX, MessageKeyMap.validate.textMaxLength),
});
export type TenantPlanReceiptVoidInput = z.infer<typeof TenantPlanReceiptVoidSchema>;

export const TenantPlanReceiptReissueSchema = z.object({
    purchaseId: z.string().min(1, MessageKeyMap.validate.required),
});
export type TenantPlanReceiptReissueInput = z.infer<typeof TenantPlanReceiptReissueSchema>;
