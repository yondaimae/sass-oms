import {describe, it, expect, vi} from 'vitest';
import {ProfileFindOwnerRecipientsOrchestrator} from './profileFindOwnerRecipients.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';
import {IProfileRepository} from '@/server/users/domain/repositories/profile.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';

// B5 — ผู้รับอีเมลเตือนหมดอายุ ดู docs/feature/tenant/plan-expiry-reminder-email.md
const make = (ownerIds: string[], profiles: ProfileEntity[]) => {
    const memberships = {findOwnerProfileIdsByTenantId: vi.fn().mockResolvedValue(ownerIds)} as unknown as IMemberShipRepository;
    const profileRepo = {findManyByIds: vi.fn().mockResolvedValue(profiles)} as unknown as IProfileRepository;
    return {memberships, profileRepo, orchestrator: new ProfileFindOwnerRecipientsOrchestrator(memberships, profileRepo)};
};

describe('ProfileFindOwnerRecipientsOrchestrator', () => {
    it('Rule I: returns the decrypted name and email of every owner of the tenant', async () => {
        const {orchestrator, memberships, profileRepo} = make(['p-1', 'p-2'], [
            ProfileEntity.create({id: 'p-1', email: 'a@example.com', firstName: 'สมชาย', lastName: 'ใจดี'}),
            ProfileEntity.create({id: 'p-2', email: 'b@example.com', firstName: 'สมหญิง', lastName: 'ใจงาม'}),
        ]);
        expect(await orchestrator.execute('tenant-1')).toEqual([
            {name: 'สมชาย ใจดี', email: 'a@example.com'},
            {name: 'สมหญิง ใจงาม', email: 'b@example.com'},
        ]);
        expect(memberships.findOwnerProfileIdsByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(profileRepo.findManyByIds).toHaveBeenCalledWith(['p-1', 'p-2']);
    });

    it('returns an empty list without loading profiles when the tenant has no owner', async () => {
        const {orchestrator, profileRepo} = make([], []);
        expect(await orchestrator.execute('tenant-1')).toEqual([]);
        expect(profileRepo.findManyByIds).not.toHaveBeenCalled();
    });

});
