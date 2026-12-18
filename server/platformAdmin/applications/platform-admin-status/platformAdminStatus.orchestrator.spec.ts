import {describe, it, expect, vi} from 'vitest';
import {PlatformAdminStatusOrchestrator} from './platformAdminStatus.orchestrator';
import {IPlatformAdminRepository} from '@/server/platformAdmin/domain/repositories/platformAdmin.repository';

const makeRepo = (isAdmin: boolean): IPlatformAdminRepository => ({
    isPlatformAdmin: vi.fn().mockResolvedValue(isAdmin),
    listActiveProfileIds: vi.fn(),
});

describe('PlatformAdminStatusOrchestrator', () => {
    it('answers true for a platform admin', async () => {
        expect(await new PlatformAdminStatusOrchestrator(makeRepo(true)).execute('admin-1')).toBe(true);
    });

    it('answers false (does NOT throw) for anyone else — asking "are you an admin?" is not an authorization failure', async () => {
        expect(await new PlatformAdminStatusOrchestrator(makeRepo(false)).execute('owner-1')).toBe(false);
    });
});
