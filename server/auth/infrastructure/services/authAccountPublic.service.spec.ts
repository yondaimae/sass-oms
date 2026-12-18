import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AuthAccountPublicService} from './authAccountPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockCreateUseCase = {handle: vi.fn()};
const mockDeleteUseCase = {handle: vi.fn()};
const mockInviteEmailUseCase = {handle: vi.fn()};

describe('AuthAccountPublicService', () => {
    let service: AuthAccountPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new AuthAccountPublicService(
            mockCreateUseCase as any, mockDeleteUseCase as any, mockInviteEmailUseCase as any,
        );
    });

    it('createAccount reads traceId/audit from ALS and forwards them to AccountCreateUseCase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'users-service'}});
        mockCreateUseCase.handle.mockResolvedValueOnce({id: 'user-1'});

        const result = await service.createAccount('new@example.com');

        expect(mockCreateUseCase.handle).toHaveBeenCalledWith(
            {email: 'new@example.com'}, 'trace-1', {ip: '127.0.0.1', userAgent: 'users-service'},
        );
        expect(result).toEqual({id: 'user-1'});
    });

    it('deleteAccount reads traceId/audit from ALS and forwards them to AccountDeleteUseCase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '127.0.0.2', userAgent: 'users-service'}});
        mockDeleteUseCase.handle.mockResolvedValueOnce(undefined);

        await service.deleteAccount('user-1');

        expect(mockDeleteUseCase.handle).toHaveBeenCalledWith(
            {id: 'user-1'}, 'trace-2', {ip: '127.0.0.2', userAgent: 'users-service'},
        );
    });

    it('sendInviteEmail reads traceId/audit from ALS and forwards them to AccountInviteEmailUseCase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '127.0.0.3', userAgent: 'users-service'}});
        mockInviteEmailUseCase.handle.mockResolvedValueOnce(undefined);

        await service.sendInviteEmail('user-1', 'new@example.com');

        expect(mockInviteEmailUseCase.handle).toHaveBeenCalledWith(
            {userId: 'user-1', email: 'new@example.com'}, 'trace-3', {ip: '127.0.0.3', userAgent: 'users-service'},
        );
    });
});
