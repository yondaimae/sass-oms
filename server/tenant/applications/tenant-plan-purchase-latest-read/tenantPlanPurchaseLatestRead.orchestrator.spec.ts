import {describe, it, expect, vi} from 'vitest';
import {TenantPlanPurchaseLatestReadOrchestrator} from './tenantPlanPurchaseLatestRead.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';

describe('TenantPlanPurchaseLatestReadOrchestrator', () => {
    it('returns the latest purchase state of the caller workspace tenant', async () => {
        const repo = {findLatestPlanPurchaseByWorkSpaceId: vi.fn()} as unknown as ITenantRepository;
        const latest = {id: 'p-1', status: 'REJECTED', planName: 'Basic', rejectReason: 'ยอดไม่ตรง', createdAt: new Date()};
        vi.mocked(repo.findLatestPlanPurchaseByWorkSpaceId).mockResolvedValueOnce(latest as never);

        const result = await new TenantPlanPurchaseLatestReadOrchestrator(repo).execute('ws-1');

        expect(repo.findLatestPlanPurchaseByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(result).toBe(latest);
    });

    it('returns null when the tenant never submitted a purchase', async () => {
        const repo = {findLatestPlanPurchaseByWorkSpaceId: vi.fn().mockResolvedValue(null)} as unknown as ITenantRepository;
        expect(await new TenantPlanPurchaseLatestReadOrchestrator(repo).execute('ws-1')).toBeNull();
    });
});
