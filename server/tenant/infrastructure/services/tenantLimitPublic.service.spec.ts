import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantLimitPublicService} from './tenantLimitPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockCheckUseCase = {handle: vi.fn()};
const mockUserCheckUseCase = {handle: vi.fn()};

describe('TenantLimitPublicService', () => {
    let service: TenantLimitPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new TenantLimitPublicService(mockCheckUseCase as any, mockUserCheckUseCase as any);
    });

    it('checkCanCreateRoom reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'rooms-service'}});
        mockCheckUseCase.handle.mockResolvedValueOnce({allowed: true});

        const result = await service.checkCanCreateRoom({workSpaceId: 'ws-1', currentCount: 4, requestedCount: 1});

        expect(mockCheckUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', currentCount: 4, requestedCount: 1},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'rooms-service'},
        );
        expect(result).toEqual({allowed: true});
    });

    it('still forwards undefined traceId/audit when called outside withTrace', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({});
        mockCheckUseCase.handle.mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

        await service.checkCanCreateRoom({workSpaceId: 'ws-1', currentCount: 10, requestedCount: 1});

        expect(mockCheckUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', currentCount: 10, requestedCount: 1},
            undefined,
            undefined,
        );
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
        expect(mockCheckUseCase.handle).not.toHaveBeenCalled();
    });
});
