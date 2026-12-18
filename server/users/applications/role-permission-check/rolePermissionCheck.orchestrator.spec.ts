import {describe, it, expect, vi} from 'vitest';
import {RolePermissionCheckOrchestrator} from './rolePermissionCheck.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('RolePermissionCheckOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.hasPermission and returns its result as-is', async () => {
        const repo = {hasPermission: vi.fn().mockResolvedValue(true)};
        const result = await new RolePermissionCheckOrchestrator(repo as never).execute({roleId: 'OWNER', permissionKey: 'view_room'});
        expect(repo.hasPermission).toHaveBeenCalledWith(...['OWNER', 'view_room']);
        expect(result).toEqual(true);
    });
});
