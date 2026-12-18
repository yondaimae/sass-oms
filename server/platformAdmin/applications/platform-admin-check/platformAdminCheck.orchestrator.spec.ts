import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlatformAdminCheckOrchestrator} from './platformAdminCheck.orchestrator';
import {IPlatformAdminRepository} from '@/server/platformAdmin/domain/repositories/platformAdmin.repository';
import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';

const makeRepo = (): IPlatformAdminRepository => ({
    isPlatformAdmin: vi.fn(),
    listActiveProfileIds: vi.fn(),
});

describe('PlatformAdminCheckOrchestrator', () => {
    let repo: IPlatformAdminRepository;
    let orchestrator: PlatformAdminCheckOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new PlatformAdminCheckOrchestrator(repo);
    });

    it('Rule G: denies a profile that is not a PlatformAdmin (an OWNER or a membership SUPER_ADMIN gets no admin rights)', async () => {
        vi.mocked(repo.isPlatformAdmin).mockResolvedValueOnce(false);
        await expect(orchestrator.execute('owner-profile')).rejects.toBeInstanceOf(NotPlatformAdminError);
        expect(repo.isPlatformAdmin).toHaveBeenCalledWith('owner-profile');
    });

    it('Rule G: lets a PlatformAdmin through', async () => {
        vi.mocked(repo.isPlatformAdmin).mockResolvedValueOnce(true);
        await expect(orchestrator.execute('admin-profile')).resolves.toBeUndefined();
    });
});
