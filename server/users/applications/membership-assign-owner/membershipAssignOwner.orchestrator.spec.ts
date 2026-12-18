import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MembershipAssignOwnerOrchestrator} from './membershipAssignOwner.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';

const makeProfileRepo = (): IProfileRepository => ({
    create: vi.fn(),
    findByEmail: vi.fn(),
    assignToMemberShip: vi.fn(),
    findById: vi.fn(),
    findProfileById: vi.fn(),
    update: vi.fn(),
    findManyByIds: vi.fn(),
});

describe('MembershipAssignOwnerOrchestrator', () => {
    let repo: IProfileRepository;
    let orchestrator: MembershipAssignOwnerOrchestrator;

    beforeEach(() => {
        repo = makeProfileRepo();
        orchestrator = new MembershipAssignOwnerOrchestrator(repo);
    });

    it('assigns the given profile as OWNER of the given workspace', async () => {
        await orchestrator.execute({profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'});
        // Rule B (phase 2) — membership ใหม่มี tenantId ของ workspace
        expect(repo.assignToMemberShip).toHaveBeenCalledWith('p1', 'ws-1', 'OWNER', 'tenant-1');
    });
});
