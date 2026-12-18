import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UserRoleChangeOrchestrator} from './userRoleChange.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';
import {LastOwnerError, MembershipNotFoundError} from '@/server/users/domain/errors/user.error';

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

describe('UserRoleChangeOrchestrator', () => {
    let repo: IMemberShipRepository;
    let orchestrator: UserRoleChangeOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new UserRoleChangeOrchestrator(repo);
    });

    it('Rule J: throws MembershipNotFoundError when the membership does not belong to the given workspace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({membershipId: 'm1', roleId: 'OPERATOR', workSpaceId: 'ws-1', actorProfileId: 'actor-1'}))
            .rejects.toBeInstanceOf(MembershipNotFoundError);
        expect(repo.updateRole).not.toHaveBeenCalled();
    });

    it('Rule F: blocks changing the sole OWNER to a non-OWNER role', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OWNER'});
        vi.mocked(repo.countOwnersByWorkSpaceId).mockResolvedValueOnce(0);

        await expect(orchestrator.execute({membershipId: 'm1', roleId: 'OPERATOR', workSpaceId: 'ws-1', actorProfileId: 'actor-1'}))
            .rejects.toBeInstanceOf(LastOwnerError);
        expect(repo.countOwnersByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'm1');
        expect(repo.updateRole).not.toHaveBeenCalled();
    });

    it('Rule F: allows changing an OWNER role when another OWNER still exists in the workspace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OWNER'});
        vi.mocked(repo.countOwnersByWorkSpaceId).mockResolvedValueOnce(1);

        await orchestrator.execute({membershipId: 'm1', roleId: 'OPERATOR', workSpaceId: 'ws-1', actorProfileId: 'actor-1'});
        expect(repo.updateRole).toHaveBeenCalledWith('m1', 'OPERATOR');
    });

    it('does not check the last-owner guard when the membership is not currently an OWNER', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OPERATOR'});

        await orchestrator.execute({membershipId: 'm1', roleId: 'OWNER', workSpaceId: 'ws-1', actorProfileId: 'actor-1'});
        expect(repo.countOwnersByWorkSpaceId).not.toHaveBeenCalled();
        expect(repo.updateRole).toHaveBeenCalledWith('m1', 'OWNER');
    });
});
