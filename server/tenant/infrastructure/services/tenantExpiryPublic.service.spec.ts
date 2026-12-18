import {describe, it, expect, vi} from 'vitest';
import {TenantExpiryPublicService} from './tenantExpiryPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({getAuditContext: vi.fn(() => ({traceId: 'trace-1', audit: {ip: '1.1.1.1', userAgent: 'ua'}}))}));

describe('TenantExpiryPublicService', () => {
    // C2 — docs/feature/auth/email-confirmation-and-trial-block.md
    it('endTrialIfTrialing goes through its own usecase with traceId/audit read from ALS', async () => {
        const trialEnd = {handle: vi.fn().mockResolvedValue({ended: true})};
        const service = new TenantExpiryPublicService({handle: vi.fn()} as any, trialEnd as any);
        expect(await service.endTrialIfTrialing('ws-1')).toEqual({ended: true});
        expect(trialEnd.handle).toHaveBeenCalledWith({workSpaceId: 'ws-1'}, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});
    });

    it('checkExpired still goes through the expiry check usecase', async () => {
        const check = {handle: vi.fn().mockResolvedValue({expired: false})};
        const service = new TenantExpiryPublicService(check as any, {handle: vi.fn()} as any);
        expect(await service.checkExpired('ws-1')).toEqual({expired: false});
        expect(check.handle).toHaveBeenCalledWith({workSpaceId: 'ws-1'}, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});
    });
});
