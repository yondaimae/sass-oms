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
    workSpaceContainer: vi.fn(() => ({workSpaceProfileUpdateUseCase: {handle: updateHandle}})),
}));

import {workSpaceProfileUpdateAction} from './workSpaceProfileUpdate.action';

// ดู docs/fix/billing/billing-report-and-setup-ux.md
describe('workSpaceProfileUpdateAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'owner-1'});
        updateHandle.mockResolvedValue(undefined);
    });

    // checklist/profile อ่านสดแล้ว (ไม่มี cache ให้ล้าง) — docs/fix/cache/onboarding-checklist-stale-across-replicas.md
    it('Rule B: refreshes the settings page after saving, without per-replica tag invalidation', async () => {
        await workSpaceProfileUpdateAction({name: 'หอพักใหม่'});

        expect(updateTag).not.toHaveBeenCalled();
        expect(revalidatePath).toHaveBeenCalledWith('/settings/information');
    });
});
