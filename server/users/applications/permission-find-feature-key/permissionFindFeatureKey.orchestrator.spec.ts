import {describe, it, expect, vi} from 'vitest';
import {PermissionFindFeatureKeyOrchestrator} from './permissionFindFeatureKey.orchestrator';

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('PermissionFindFeatureKeyOrchestrator', () => {
    it('forwards the command to IMemberShipRepository.findPermissionFeatureKey and returns its result as-is', async () => {
        const repo = {findPermissionFeatureKey: vi.fn().mockResolvedValue('room_management')};
        const result = await new PermissionFindFeatureKeyOrchestrator(repo as never).execute({permissionKey: 'add_room'});
        expect(repo.findPermissionFeatureKey).toHaveBeenCalledWith(...['add_room']);
        expect(result).toEqual('room_management');
    });
});
