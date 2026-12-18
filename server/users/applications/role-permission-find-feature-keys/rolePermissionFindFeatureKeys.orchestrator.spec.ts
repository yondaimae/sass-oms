import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RolePermissionFindFeatureKeysOrchestrator} from './rolePermissionFindFeatureKeys.orchestrator';
import {IPermissionRepository} from '@/server/users/domain/repositories/permission.repository';

const makeRepo = (): IPermissionRepository => ({
    findFeatureKeysByRoleId: vi.fn(),
    findKeysByRoleId: vi.fn(),
});

describe('RolePermissionFindFeatureKeysOrchestrator', () => {
    let repo: IPermissionRepository;
    let orchestrator: RolePermissionFindFeatureKeysOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RolePermissionFindFeatureKeysOrchestrator(repo);
    });

    it('returns the feature keys the role has permissions under', async () => {
        vi.mocked(repo.findFeatureKeysByRoleId).mockResolvedValueOnce(['dashboard_management', 'room_management']);

        const result = await orchestrator.execute({roleId: 'role-1'});

        expect(result).toEqual(['dashboard_management', 'room_management']);
        expect(repo.findFeatureKeysByRoleId).toHaveBeenCalledWith('role-1');
    });
});
