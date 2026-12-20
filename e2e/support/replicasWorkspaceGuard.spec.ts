import {describe, it, expect} from 'vitest';
import {assertResettableReplicasWorkspace, E2E_REPLICAS_WORKSPACE_NAME} from './replicasWorkspaceGuard';

// prod-like E2E reset (hard delete การตั้งค่า) ได้เฉพาะ workspace ทดสอบที่ตั้งใจไว้เท่านั้น ดู docs/feature/ops/prodlike-e2e-release-gate.md
const workspace = {id: 'ws-replicas', name: E2E_REPLICAS_WORKSPACE_NAME, tenantId: 'tenant-e2e', deletedAt: null};
const valid = {workspace, isMember: true, mainTenantId: 'tenant-e2e'};

describe('assertResettableReplicasWorkspace', () => {
    it('allows the E2E Replicas workspace of the E2E account', () => {
        expect(() => assertResettableReplicasWorkspace(valid)).not.toThrow();
    });

    it('refuses when the workspace does not exist or is deleted', () => {
        expect(() => assertResettableReplicasWorkspace({...valid, workspace: null})).toThrow(/seed-e2e-workspace/);
        expect(() => assertResettableReplicasWorkspace({...valid, workspace: {...workspace, deletedAt: new Date()}})).toThrow();
    });

    it('refuses a workspace with any other name (including the billing E2E workspace)', () => {
        for (const name of ['E2E Shop', 'E2E Second Shop', 'e2e replicas']) {
            expect(() => assertResettableReplicasWorkspace({...valid, workspace: {...workspace, name}}), name).toThrow();
        }
    });

    it('refuses when the E2E account is not a member', () => {
        expect(() => assertResettableReplicasWorkspace({...valid, isMember: false})).toThrow();
    });

    it("refuses a workspace outside the E2E account's tenant", () => {
        expect(() => assertResettableReplicasWorkspace({...valid, mainTenantId: 'tenant-customer'})).toThrow();
    });
});
