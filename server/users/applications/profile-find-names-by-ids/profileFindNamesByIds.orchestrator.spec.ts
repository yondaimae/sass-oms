import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileFindNamesByIdsOrchestrator} from './profileFindNamesByIds.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';

const makeProfileRepo = (): IProfileRepository => ({
    create: vi.fn(),
    findByEmail: vi.fn(),
    assignToMemberShip: vi.fn(),
    findById: vi.fn(),
    findProfileById: vi.fn(),
    update: vi.fn(),
    findManyByIds: vi.fn(),
});

describe('ProfileFindNamesByIdsOrchestrator', () => {
    let repo: IProfileRepository;
    let orchestrator: ProfileFindNamesByIdsOrchestrator;

    beforeEach(() => {
        repo = makeProfileRepo();
        orchestrator = new ProfileFindNamesByIdsOrchestrator(repo);
    });

    it('delegates to repository.findManyByIds with the given ids', async () => {
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce([]);
        await orchestrator.execute(['p1', 'p2']);
        expect(repo.findManyByIds).toHaveBeenCalledWith(['p1', 'p2']);
    });

    it('maps each entity to {id, fullName} (plaintext — decryption already happened in the repository)', async () => {
        const entities = [
            ProfileEntity.create({id: 'p1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'}),
            ProfileEntity.create({id: 'p2', email: 'b@test.com', firstName: 'Somsri', lastName: 'Sukjai'}),
        ];
        vi.mocked(repo.findManyByIds).mockResolvedValueOnce(entities);

        const result = await orchestrator.execute(['p1', 'p2']);

        expect(result).toEqual([
            {id: 'p1', fullName: 'Somchai Jaidee'},
            {id: 'p2', fullName: 'Somsri Sukjai'},
        ]);
    });
});
