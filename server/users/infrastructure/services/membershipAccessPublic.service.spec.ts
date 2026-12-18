import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MembershipAccessPublicService} from './membershipAccessPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const findByProfileAndWorkspaceUseCase = {handle: vi.fn()};
const findFirstUseCase = {handle: vi.fn()};
const rolePermissionCheckUseCase = {handle: vi.fn()};
const permissionFindFeatureKeyUseCase = {handle: vi.fn()};
const listWorkspaceIdsUseCase = {handle: vi.fn()};
const AUDIT = {ip: '127.0.0.1', userAgent: 'auth-service'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('MembershipAccessPublicService', () => {
    let service: MembershipAccessPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getAuditContext).mockReturnValue({traceId: 'trace-1', audit: AUDIT});
        service = new MembershipAccessPublicService(
            findByProfileAndWorkspaceUseCase as never,
            findFirstUseCase as never,
            rolePermissionCheckUseCase as never,
            permissionFindFeatureKeyUseCase as never,
            listWorkspaceIdsUseCase as never,
        );
    });

    it('findByProfileAndWorkspace goes through its own usecase with traceId/audit from ALS', async () => {
        findByProfileAndWorkspaceUseCase.handle.mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'OWNER'});
        const result = await service.findByProfileAndWorkspace('p1', 'ws-1');
        expect(findByProfileAndWorkspaceUseCase.handle).toHaveBeenCalledWith({profileId: 'p1', workspaceId: 'ws-1'}, 'trace-1', AUDIT);
        expect(result).toEqual({workspaceId: 'ws-1', roleId: 'OWNER'});
    });

    it('findFirst goes through its own usecase with traceId/audit from ALS', async () => {
        findFirstUseCase.handle.mockResolvedValueOnce(null);
        const result = await service.findFirst('p1');
        expect(findFirstUseCase.handle).toHaveBeenCalledWith({profileId: 'p1'}, 'trace-1', AUDIT);
        expect(result).toBeNull();
    });

    it('hasPermission goes through its own usecase with traceId/audit from ALS', async () => {
        rolePermissionCheckUseCase.handle.mockResolvedValueOnce(true);
        const result = await service.hasPermission('OWNER', 'view_room');
        expect(rolePermissionCheckUseCase.handle).toHaveBeenCalledWith({roleId: 'OWNER', permissionKey: 'view_room'}, 'trace-1', AUDIT);
        expect(result).toBe(true);
    });

    it('findPermissionFeatureKey goes through its own usecase with traceId/audit from ALS', async () => {
        permissionFindFeatureKeyUseCase.handle.mockResolvedValueOnce('room_management');
        const result = await service.findPermissionFeatureKey('add_room');
        expect(permissionFindFeatureKeyUseCase.handle).toHaveBeenCalledWith({permissionKey: 'add_room'}, 'trace-1', AUDIT);
        expect(result).toBe('room_management');
    });

    // tenant — รายการ "หอพักของฉัน" ทุก tenant docs/fix/users/add-member-from-other-tenant.md
    it('listLiveWorkspaceIdsByProfile goes through its own usecase with traceId/audit read from ALS', async () => {
        listWorkspaceIdsUseCase.handle.mockResolvedValueOnce(['ws-1', 'ws-9']);
        expect(await service.listLiveWorkspaceIdsByProfile('p-1')).toEqual(['ws-1', 'ws-9']);
        expect(listWorkspaceIdsUseCase.handle).toHaveBeenCalledWith('p-1', 'trace-1', AUDIT);
    });
});
