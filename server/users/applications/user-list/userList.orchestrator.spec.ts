import {describe, it, expect, vi} from 'vitest';
import {UserListOrchestrator} from './userList.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';

const makeRepo = (): IMemberShipRepository => ({
    findFirst: vi.fn(),
    hasPermission: vi.fn(),
    findByProfileAndWorkspace: vi.fn(),
    findPermissionFeatureKey: vi.fn(),
    countDistinctProfilesByTenantId: vi.fn(),
    softDeleteByWorkspaceId: vi.fn(),
    countOwnersByWorkSpaceId: vi.fn(),
    listByWorkSpaceId: vi.fn(),
    findById: vi.fn(),
    updateRole: vi.fn(),
    softDelete: vi.fn(),
    listByProfileAndTenant: vi.fn(),
    restore: vi.fn(), findOwnerProfileIdsByTenantId: vi.fn(), listLiveWorkspaceIdsByProfile: vi.fn(),
});

describe('UserListOrchestrator', () => {
    it('lists members of the given workspace', async () => {
        const repo = makeRepo();
        const rows = [{
            membershipId: 'm1', profileId: 'p1', email: 'a@example.com',
            firstName: 'A', lastName: 'B', roleId: 'OWNER', createdAt: new Date(),
        }];
        vi.mocked(repo.listByWorkSpaceId).mockResolvedValueOnce(rows);

        const orchestrator = new UserListOrchestrator(repo);
        const result = await orchestrator.execute({workSpaceId: 'ws-1'});

        expect(result).toEqual(rows);
        expect(repo.listByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });
});
