import {describe, it, expect, vi} from 'vitest';
import {ProfileFindRecipientOrchestrator} from './profileFindRecipient.orchestrator';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';

const makeRepo = (profile: ProfileEntity | null): IProfileRepository => ({
    create: vi.fn(), findByEmail: vi.fn(), assignToMemberShip: vi.fn(), findById: vi.fn(),
    findProfileById: vi.fn().mockResolvedValue(profile), update: vi.fn(), findManyByIds: vi.fn(),
});

describe('ProfileFindRecipientOrchestrator', () => {
    it('returns the decrypted full name and email of the profile as a notification recipient', async () => {
        const profile = ProfileEntity.create({id: 'p-1', email: 'owner@example.com', firstName: 'สมชาย', lastName: 'ใจดี'});
        const result = await new ProfileFindRecipientOrchestrator(makeRepo(profile)).execute('p-1');
        expect(result).toEqual({name: 'สมชาย ใจดี', email: 'owner@example.com'});
    });

    it('returns null when the profile no longer exists', async () => {
        expect(await new ProfileFindRecipientOrchestrator(makeRepo(null)).execute('gone')).toBeNull();
    });
});
