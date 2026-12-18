import {describe, it, expect, vi} from 'vitest';
import {ProfileFindContactsByIdsOrchestrator} from './profileFindContactsByIds.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';

const makeRepo = (profiles: ProfileEntity[]): IProfileRepository => ({
    create: vi.fn(), findByEmail: vi.fn(), assignToMemberShip: vi.fn(), findById: vi.fn(), findProfileById: vi.fn(),
    update: vi.fn(), findManyByIds: vi.fn().mockResolvedValue(profiles),
});

describe('ProfileFindContactsByIdsOrchestrator', () => {
    it('returns id + decrypted full name + email for each profile in one batch lookup', async () => {
        const repo = makeRepo([
            ProfileEntity.create({id: 'p-1', email: 'a@example.com', firstName: 'สมชาย', lastName: 'ใจดี'}),
            ProfileEntity.create({id: 'p-2', email: 'b@example.com', firstName: 'สมหญิง', lastName: 'รักดี'}),
        ]);

        const result = await new ProfileFindContactsByIdsOrchestrator(repo).execute(['p-1', 'p-2']);

        expect(repo.findManyByIds).toHaveBeenCalledTimes(1);
        expect(repo.findManyByIds).toHaveBeenCalledWith(['p-1', 'p-2']);
        expect(result).toEqual([
            {id: 'p-1', name: 'สมชาย ใจดี', email: 'a@example.com'},
            {id: 'p-2', name: 'สมหญิง รักดี', email: 'b@example.com'},
        ]);
    });

    it('skips profiles that no longer exist instead of failing', async () => {
        const repo = makeRepo([ProfileEntity.create({id: 'p-1', email: 'a@example.com', firstName: 'ก', lastName: 'ข'})]);
        const result = await new ProfileFindContactsByIdsOrchestrator(repo).execute(['p-1', 'gone']);
        expect(result.map((r) => r.id)).toEqual(['p-1']);
    });
});
