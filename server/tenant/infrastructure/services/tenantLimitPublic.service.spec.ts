import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantLimitPublicService} from './tenantLimitPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

// S2a — limit ห้องถูกลบ (docs/feature/bakery/S2a-remove-dorm-business-code.md) เหลือ limit ผู้ใช้
const mockUserCheckUseCase = {handle: vi.fn()};

describe('TenantLimitPublicService', () => {
    let service: TenantLimitPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new TenantLimitPublicService(mockUserCheckUseCase as any);
    });

    it('checkCanCreateUser reads traceId/audit from ALS and forwards them to its own usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '127.0.0.2', userAgent: 'users-service'}});
        mockUserCheckUseCase.handle.mockResolvedValueOnce({allowed: true});

        const result = await service.checkCanCreateUser({workSpaceId: 'ws-1', currentCount: 2, requestedCount: 1});

        expect(mockUserCheckUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', currentCount: 2, requestedCount: 1},
            'trace-2',
            {ip: '127.0.0.2', userAgent: 'users-service'},
        );
        expect(result).toEqual({allowed: true});
    });

    it('still forwards undefined traceId/audit when called outside withTrace', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({});
        mockUserCheckUseCase.handle.mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

        await service.checkCanCreateUser({workSpaceId: 'ws-1', currentCount: 3, requestedCount: 1});

        expect(mockUserCheckUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', currentCount: 3, requestedCount: 1},
            undefined,
            undefined,
        );
    });

    it('Rule D: no room limit is exposed any more', () => {
        expect('checkCanCreateRoom' in service).toBe(false);
    });
});
