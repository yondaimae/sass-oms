import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileReadOrchestrator} from './profileRead.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {IStorageRepository} from '@/server/users/domain/contracts/storage.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';
import {ProfileNotFoundError} from '@/server/users/domain/errors/user.error';

const makeProfileRepo = (): IProfileRepository => ({
    create: vi.fn(),
    findByEmail: vi.fn(),
    assignToMemberShip: vi.fn(),
    findById: vi.fn(),
    findProfileById: vi.fn(),
    update: vi.fn(),
    findManyByIds: vi.fn(),
});

const makeStorageRepo = (): IStorageRepository => ({
    delete: vi.fn(),
    createSignedUrl: vi.fn(),
});

const makeProfile = (avatarPath: string | null, avatarBucket: string | null = 'avatars') => ProfileEntity.create({
    id: 'profile-1',
    email: 'a@test.com',
    firstName: 'Somchai',
    lastName: 'Jaidee',
    avatarPath,
    avatarBucket: avatarPath ? avatarBucket : null,
});

describe('ProfileReadOrchestrator', () => {
    let profileRepo: IProfileRepository;
    let storageRepo: IStorageRepository;
    let orchestrator: ProfileReadOrchestrator;

    beforeEach(() => {
        profileRepo = makeProfileRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new ProfileReadOrchestrator(profileRepo, storageRepo);
    });

    it('throws ProfileNotFoundError when the profile does not exist', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('profile-1')).rejects.toBeInstanceOf(ProfileNotFoundError);
    });

    // Rule E — ไม่ sign path ที่ไม่ใช่ของเจ้าของ แม้จะค้างอยู่ใน DB แล้ว
    it('returns a null avatarUrl for a stored path outside the user scope', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(makeProfile('avatars/profile-OTHER/x.png'));

        const result = await orchestrator.execute('profile-1');

        expect(result.avatarUrl).toBeNull();
        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });

    it('signs an owned avatar path with the avatars bucket, ignoring the stored bucket', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            makeProfile('avatars/profile-1/a.png', 'platFormSlip'),
        );
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed.example/a');

        const result = await orchestrator.execute('profile-1');

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('avatars/profile-1/a.png', 'avatars', 3600);
        expect(result.avatarUrl).toBe('https://signed.example/a');
    });

    it('does not sign anything when the profile has no avatar', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(makeProfile(null));

        await orchestrator.execute('profile-1');

        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });
});

// docs/fix/storage/client-supplied-logo-avatar-url.md — ไม่มี path = ไม่มีรูป ไม่คืน URL ที่ค้างใน DB
describe('ProfileReadOrchestrator — stored avatarUrl without a path', () => {
    it('returns a null avatarUrl when only an external URL is stored', async () => {
        const profileRepo = makeProfileRepo();
        const storageRepo = makeStorageRepo();
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(ProfileEntity.create({
            id: 'profile-1', email: 'a@test.com', firstName: 'A', lastName: 'B',
            avatarUrl: 'https://evil.example/track.png', avatarPath: null,
        }));

        const result = await new ProfileReadOrchestrator(profileRepo, storageRepo).execute('profile-1');

        expect(result.avatarUrl).toBeNull();
        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });
});
