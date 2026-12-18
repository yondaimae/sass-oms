import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantProvisionPublicService} from './tenantProvisionPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const tenantCreateUseCase = {handle: vi.fn()};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('TenantProvisionPublicService', () => {
    beforeEach(() => vi.clearAllMocks());

    it('create goes through its usecase with traceId/audit from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '1.1.1.1', userAgent: 'ua'}});
        tenantCreateUseCase.handle.mockResolvedValueOnce({id: 't1'});
        const props = {name: 'Default', planId: 'FreeTrial', status: 'TRIALING' as const, trialEndsAt: null};

        const result = await new TenantProvisionPublicService(tenantCreateUseCase as never).create(props);

        expect(tenantCreateUseCase.handle).toHaveBeenCalledWith(props, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});
        expect(result).toEqual({id: 't1'});
    });
});
