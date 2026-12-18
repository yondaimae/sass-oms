import {describe, it, expect, vi} from 'vitest';
import {TenantPlanPurchaseHistoryListOrchestrator} from './tenantPlanPurchaseHistoryList.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';

describe('TenantPlanPurchaseHistoryListOrchestrator', () => {
    it('reads the caller workspace tenant history with the requested page', async () => {
        const page = {items: [], total: 0};
        const repo = {listPlanPurchaseHistoryByWorkSpaceId: vi.fn().mockResolvedValue(page)} as unknown as ITenantRepository;

        const result = await new TenantPlanPurchaseHistoryListOrchestrator(repo).execute({workSpaceId: 'ws-1', skip: 10, take: 10});

        expect(repo.listPlanPurchaseHistoryByWorkSpaceId).toHaveBeenCalledWith('ws-1', {skip: 10, take: 10});
        expect(result).toBe(page);
    });
});
