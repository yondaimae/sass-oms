import {describe, it, expect} from 'vitest';
import {TenantPlanPurchaseSlipAttachSchema} from './tenantPlanPurchase.dto';
import {TenantPlanPurchaseRejectSchema} from './tenantPlanPurchaseReview.dto';

// security review #3 — ข้อความอิสระต้องมีเพดาน (ไปอยู่ใน DB, หน้าแอดมิน และอีเมลแจ้งเตือน)
const attach = (note: string | undefined) => ({purchaseId: 'p-1', slipPath: 'plan-purchases/ws-1/a.png', note});

describe('plan purchase free-text limits', () => {
    it('accepts a slip note up to 500 characters and trims it', () => {
        expect(TenantPlanPurchaseSlipAttachSchema.parse(attach(`  ${'ก'.repeat(500)}  `)).note).toHaveLength(500);
        expect(TenantPlanPurchaseSlipAttachSchema.safeParse(attach(undefined)).success).toBe(true);
    });

    it('rejects a slip note over 500 characters', () => {
        expect(TenantPlanPurchaseSlipAttachSchema.safeParse(attach('x'.repeat(501))).success).toBe(false);
    });

    it('limits the admin reject reason to 500 characters and still requires one', () => {
        expect(TenantPlanPurchaseRejectSchema.safeParse({purchaseId: 'p-1', reason: 'x'.repeat(500)}).success).toBe(true);
        expect(TenantPlanPurchaseRejectSchema.safeParse({purchaseId: 'p-1', reason: 'x'.repeat(501)}).success).toBe(false);
        expect(TenantPlanPurchaseRejectSchema.safeParse({purchaseId: 'p-1', reason: '   '}).success).toBe(false);
    });
});
