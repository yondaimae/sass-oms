import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RolePermissionPublicService} from './rolePermissionPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockUseCase = {handle: vi.fn()};

describe('RolePermissionPublicService', () => {
    let service: RolePermissionPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new RolePermissionPublicService(mockUseCase as any);
    });

    it('findFeatureKeysByRoleId reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'tenant-service'}});
        mockUseCase.handle.mockResolvedValueOnce(['dashboard_management']);

        const result = await service.findFeatureKeysByRoleId('role-1');

        expect(mockUseCase.handle).toHaveBeenCalledWith(
            {roleId: 'role-1'},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'tenant-service'},
        );
        expect(result).toEqual(['dashboard_management']);
    });

    it('still forwards undefined traceId/audit when called outside withTrace', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({});
        mockUseCase.handle.mockResolvedValueOnce([]);

        await service.findFeatureKeysByRoleId('role-1');

        expect(mockUseCase.handle).toHaveBeenCalledWith({roleId: 'role-1'}, undefined, undefined);
    });
});
