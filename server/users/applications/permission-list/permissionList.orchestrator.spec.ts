import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PermissionListOrchestrator} from './permissionList.orchestrator';
import {IPermissionRepository} from '@/server/users/domain/repositories/permission.repository';

const makeRepo = (): IPermissionRepository => ({
    findFeatureKeysByRoleId: vi.fn(),
    findKeysByRoleId: vi.fn(),
});

describe('PermissionListOrchestrator', () => {
    let repo: IPermissionRepository;
    let orchestrator: PermissionListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new PermissionListOrchestrator(repo);
    });

    it('returns the permission keys the role has', async () => {
        vi.mocked(repo.findKeysByRoleId).mockResolvedValueOnce(['view_room', 'add_room']);

        const result = await orchestrator.execute({roleId: 'role-1'});

        expect(result).toEqual(['view_room', 'add_room']);
        expect(repo.findKeysByRoleId).toHaveBeenCalledWith('role-1');
    });
});
