import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const revalidatePath = vi.fn();
const updateTag = vi.fn();
vi.mock('next/cache', () => ({
    revalidatePath: (...args: unknown[]) => revalidatePath(...args),
    updateTag: (...args: unknown[]) => updateTag(...args),
}));

const updateHandle = vi.fn();
vi.mock('@/server/tenant/di/workSpace.container', () => ({
    workSpaceContainer: vi.fn(() => ({workSpaceUpdateUseCase: {handle: updateHandle}})),
}));

import {workspaceUpdateAction} from './workspaceUpdate.action';

// ดู docs/fix/tenant/workspace-description-in-settings.md
describe('workspaceUpdateAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-active', actorId: 'owner-1'});
        updateHandle.mockResolvedValue(undefined);
    });

    // profile อ่านสดแล้ว (ไม่มี cache ให้ล้าง) — docs/fix/cache/onboarding-checklist-stale-across-replicas.md
    it('Rule C: refreshes the settings page after editing, without per-replica tag invalidation', async () => {
        await workspaceUpdateAction({id: 'ws-other', name: 'New Name', description: 'new'});

        expect(updateTag).not.toHaveBeenCalled();
        expect(revalidatePath).toHaveBeenCalledWith('/settings/information');
    });
});
