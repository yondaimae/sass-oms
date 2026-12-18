import {describe, it, expect} from 'vitest';
import {assertResettableBillingWorkspace, E2E_BILLING_WORKSPACE_NAME} from './billingWorkspaceGuard';

// B7 — reset ของ billing E2E hard delete ข้อมูล จึงต้องลบได้เฉพาะ workspace ทดสอบที่ตั้งใจไว้เท่านั้น ดู docs/fix/e2e/b7-billing-e2e.md
const workspace = {id: 'ws-billing', name: E2E_BILLING_WORKSPACE_NAME, tenantId: 'tenant-e2e', deletedAt: null};
const valid = {workspace, isMember: true, mainTenantId: 'tenant-e2e'};

describe('assertResettableBillingWorkspace', () => {
    it('allows the E2E Billing workspace of the E2E account', () => {
        expect(() => assertResettableBillingWorkspace(valid)).not.toThrow();
    });

    it('refuses when the workspace does not exist or is deleted', () => {
        expect(() => assertResettableBillingWorkspace({...valid, workspace: null})).toThrow(/seed-e2e-workspace/);
        expect(() => assertResettableBillingWorkspace({...valid, workspace: {...workspace, deletedAt: new Date()}})).toThrow();
    });

    it('refuses a workspace with any other name', () => {
        expect(() => assertResettableBillingWorkspace({...valid, workspace: {...workspace, name: 'E2E Dorm'}})).toThrow();
        expect(() => assertResettableBillingWorkspace({...valid, workspace: {...workspace, name: 'e2e billing'}})).toThrow();
    });

    it('refuses when the E2E account is not a member', () => {
        expect(() => assertResettableBillingWorkspace({...valid, isMember: false})).toThrow();
    });

    it("refuses a workspace outside the E2E account's tenant", () => {
        expect(() => assertResettableBillingWorkspace({...valid, mainTenantId: 'tenant-customer'})).toThrow();
    });
});
