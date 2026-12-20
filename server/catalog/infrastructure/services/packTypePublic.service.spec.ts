import {describe, it, expect, vi} from 'vitest';
import {PackTypePublicService} from './packTypePublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({getAuditContext: vi.fn()}));

import {getAuditContext} from '@/server/share/libs/traceContext';

describe('PackTypePublicService', () => {
    it('hasActivePackType reads traceId/audit from ALS and forwards them to the use case', async () => {
        const useCase = {handle: vi.fn().mockResolvedValueOnce(true)};
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'ua'}});

        const result = await new PackTypePublicService(useCase as never).hasActivePackType('ws-1');

        expect(useCase.handle).toHaveBeenCalledWith('ws-1', 'trace-1', {ip: '127.0.0.1', userAgent: 'ua'});
        expect(result).toBe(true);
    });
});
