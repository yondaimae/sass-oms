import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileUpdateOrchestrator} from './profileUpdate.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {IStorageRepository} from '@/server/users/domain/contracts/storage.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';
import {ProfileAvatarInvalidError, ProfileNotFoundError, ProfileUpdateError} from '@/server/users/domain/errors/user.error';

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    profileId: 'profile-1',
    firstName: 'Somchai',
    lastName: 'Jaidee',
    phone: '0812345678',
    avatarUrl: 'https://storage.test/avatars/profile-1/new.png',
    avatarPath: 'avatars/profile-1/new.png',
    avatarBucket: 'avatars',
    ...overrides,
});

describe('ProfileUpdateOrchestrator', () => {
    let profileRepo: IProfileRepository;
    let storageRepo: IStorageRepository;
    let orchestrator: ProfileUpdateOrchestrator;

    beforeEach(() => {
        profileRepo = makeProfileRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new ProfileUpdateOrchestrator(profileRepo, storageRepo);
    });

    it('throws ProfileNotFoundError when the profile does not exist', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(ProfileNotFoundError);
        expect(profileRepo.update).not.toHaveBeenCalled();
    });

    it('throws ProfileUpdateError when repository.update returns null', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name'}),
        );
        vi.mocked(profileRepo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(ProfileUpdateError);
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('deletes the previous avatar file when a new avatar replaces it', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({
                id: 'profile-1',
                email: 'a@test.com',
                firstName: 'Old',
                lastName: 'Name',
                avatarPath: 'avatars/profile-1/old.png',
                avatarBucket: 'avatars',
            }),
        );
        vi.mocked(profileRepo.update).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'}),
        );
        await orchestrator.execute(makeCommand());
        expect(storageRepo.delete).toHaveBeenCalledWith('avatars/profile-1/old.png', 'avatars');
    });

    it('does not delete the avatar when it is unchanged', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({
                id: 'profile-1',
                email: 'a@test.com',
                firstName: 'Old',
                lastName: 'Name',
                avatarPath: 'avatars/profile-1/new.png',
                avatarBucket: 'avatars',
            }),
        );
        vi.mocked(profileRepo.update).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'}),
        );
        await orchestrator.execute(makeCommand());
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('does not fail the update when deleting the previous avatar throws', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({
                id: 'profile-1',
                email: 'a@test.com',
                firstName: 'Old',
                lastName: 'Name',
                avatarPath: 'avatars/profile-1/old.png',
                avatarBucket: 'avatars',
            }),
        );
        const updated = ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'});
        vi.mocked(profileRepo.update).mockResolvedValueOnce(updated);
        vi.mocked(storageRepo.delete).mockRejectedValueOnce(new Error('storage unavailable'));

        await expect(orchestrator.execute(makeCommand())).resolves.toBe(updated);
    });

    // Rule B — บันทึก avatar path ของคนอื่นไม่ได้ แต่ path เดิมใน DB (รวม legacy) บันทึกซ้ำได้
    it('rejects saving an avatar path from another user', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name'}),
        );
        await expect(orchestrator.execute(makeCommand({avatarPath: 'avatars/profile-OTHER/x.png'})))
            .rejects.toBeInstanceOf(ProfileAvatarInvalidError);
        expect(profileRepo.update).not.toHaveBeenCalled();
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('keeps an unchanged legacy avatar path without rejecting the profile save', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({
                id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name',
                avatarPath: 'avatars/legacy.png', avatarBucket: 'avatars',
            }),
        );
        const updated = ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'});
        vi.mocked(profileRepo.update).mockResolvedValueOnce(updated);

        await expect(orchestrator.execute(makeCommand({avatarPath: 'avatars/legacy.png'}))).resolves.toBe(updated);
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    // Rule C — bucket ถูกกำหนดโดย server เสมอ ไม่ใช่ client
    it('stores the avatars bucket regardless of client input', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name'}),
        );
        vi.mocked(profileRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({avatarBucket: 'platFormSlip'}));

        const saved = vi.mocked(profileRepo.update).mock.calls[0][0];
        expect(saved.toJSON().avatarBucket).toBe('avatars');
    });

    it('clears the avatar bucket when the avatar is removed', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name'}),
        );
        vi.mocked(profileRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({avatarPath: null, avatarUrl: null}));

        const saved = vi.mocked(profileRepo.update).mock.calls[0][0];
        expect(saved.toJSON().avatarBucket).toBeNull();
    });

    // wiring — ลบไฟล์เก่าด้วย bucket avatars เสมอ ไม่ใช่ bucket ที่ค้างอยู่ใน DB
    it('deletes the previous avatar through the storage contract with the avatars bucket', async () => {
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(
            ProfileEntity.create({
                id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name',
                avatarPath: 'avatars/profile-1/old.png', avatarBucket: 'platFormSlip',
            }),
        );
        vi.mocked(profileRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand());

        expect(storageRepo.delete).toHaveBeenCalledWith('avatars/profile-1/old.png', 'avatars');
    });
});

// docs/fix/storage/client-supplied-logo-avatar-url.md — URL ของรูปโปรไฟล์ไม่มาจาก client
describe('ProfileUpdateOrchestrator — client-supplied avatarUrl', () => {
    it('ignores an avatarUrl sent by the client and keeps the stored value', async () => {
        const profileRepo = makeProfileRepo();
        const orchestrator = new ProfileUpdateOrchestrator(profileRepo, makeStorageRepo());
        vi.mocked(profileRepo.findProfileById).mockResolvedValueOnce(ProfileEntity.create({
            id: 'profile-1', email: 'a@test.com', firstName: 'Old', lastName: 'Name',
            avatarUrl: 'stored-value', avatarPath: 'avatars/profile-1/old.png', avatarBucket: 'avatars',
        }));
        vi.mocked(profileRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({avatarUrl: 'https://evil.example/track.png'}));

        const saved = vi.mocked(profileRepo.update).mock.calls[0][0];
        expect(saved.avatarUrl).toBe('stored-value');
    });
});
