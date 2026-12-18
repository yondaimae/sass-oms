import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkspaceSwitchOrchestrator} from './workspaceSwitch.orchestrator';
import {IMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {MemberShipNotFound} from '@/server/auth/domain/errors/auth.error';

const makeMemberShipRepo = (): IMemberShipRepository => ({
    findFirst: vi.fn(),
    hasPermission: vi.fn(),
    findByProfileAndWorkspace: vi.fn(),
    findPermissionFeatureKey: vi.fn(),
});

describe('WorkspaceSwitchOrchestrator', () => {
    let memberShipRepository: IMemberShipRepository;
    let orchestrator: WorkspaceSwitchOrchestrator;

    beforeEach(() => {
        memberShipRepository = makeMemberShipRepo();
        orchestrator = new WorkspaceSwitchOrchestrator(memberShipRepository);
    });

    it('Rule D: rejects switching to a workspace the profile is not a member of', async () => {
        vi.mocked(memberShipRepository.findByProfileAndWorkspace).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({profileId: 'profile-1', workspaceId: 'ws-2'}))
            .rejects.toBeInstanceOf(MemberShipNotFound);
    });

    it('Rule F: returns the target workspaceId on a successful switch', async () => {
        vi.mocked(memberShipRepository.findByProfileAndWorkspace).mockResolvedValueOnce({workspaceId: 'ws-2', roleId: 'OWNER'});
        const result = await orchestrator.execute({profileId: 'profile-1', workspaceId: 'ws-2'});
        expect(memberShipRepository.findByProfileAndWorkspace).toHaveBeenCalledWith('profile-1', 'ws-2');
        expect(result).toEqual({workspaceId: 'ws-2'});
    });
});
