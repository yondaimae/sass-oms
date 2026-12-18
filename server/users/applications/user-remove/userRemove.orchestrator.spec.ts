import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UserRemoveOrchestrator} from './userRemove.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';
import {CannotRemoveSelfError, LastOwnerError, MembershipNotFoundError} from '@/server/users/domain/errors/user.error';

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

describe('UserRemoveOrchestrator', () => {
    let repo: IMemberShipRepository;
    let orchestrator: UserRemoveOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new UserRemoveOrchestrator(repo);
    });

    it('Rule J: throws MembershipNotFoundError when the membership does not belong to the given workspace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-1'}))
            .rejects.toBeInstanceOf(MembershipNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('Rule H: blocks a user from removing their own membership', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'actor-1', roleId: 'OPERATOR'});
        await expect(orchestrator.execute({membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-1'}))
            .rejects.toBeInstanceOf(CannotRemoveSelfError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('Rule G: blocks removing the sole OWNER of a workspace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OWNER'});
        vi.mocked(repo.countOwnersByWorkSpaceId).mockResolvedValueOnce(0);

        await expect(orchestrator.execute({membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-2'}))
            .rejects.toBeInstanceOf(LastOwnerError);
        expect(repo.countOwnersByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'm1');
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('soft-deletes the membership when all guards pass', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OWNER'});
        vi.mocked(repo.countOwnersByWorkSpaceId).mockResolvedValueOnce(1);

        await orchestrator.execute({membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-2'});
        expect(repo.softDelete).toHaveBeenCalledWith('m1');
    });

    it('does not check the last-owner guard when removing a non-OWNER member', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce({id: 'm1', profileId: 'p1', roleId: 'OPERATOR'});

        await orchestrator.execute({membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-2'});
        expect(repo.countOwnersByWorkSpaceId).not.toHaveBeenCalled();
        expect(repo.softDelete).toHaveBeenCalledWith('m1');
    });
});
