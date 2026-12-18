import {describe, it, expect, vi} from 'vitest';
import {PlatformAdminListContactsOrchestrator} from './platformAdminListContacts.orchestrator';
import {IPlatformAdminRepository} from '@/server/platformAdmin/domain/repositories/platformAdmin.repository';
import {IProfileContactRepository} from '@/server/platformAdmin/domain/contracts/profileContact.repository';

// phase 6 — ชื่อ/อีเมลมาจาก ProfilePublicService ของ users (ถอดรหัสแล้ว) ไม่ join Profile และไม่ถอดรหัส PII เอง
// ดู docs/fix/architecture/phase6-boundary-closeout.md
const makeRepo = (ids: string[]): IPlatformAdminRepository => ({
    isPlatformAdmin: vi.fn(),
    listActiveProfileIds: vi.fn().mockResolvedValue(ids),
});

describe('PlatformAdminListContactsOrchestrator', () => {
    it('Rule A: returns the name and email of every active platform admin, resolved by users', async () => {
        const profiles: IProfileContactRepository = {
            findContactsByIds: vi.fn().mockResolvedValue([
                {id: 'p-1', name: 'A B', email: 'a@x.com'},
                {id: 'p-2', name: 'C D ', email: 'c@x.com'},
            ]),
        };

        const contacts = await new PlatformAdminListContactsOrchestrator(makeRepo(['p-1', 'p-2']), profiles).execute();

        expect(profiles.findContactsByIds).toHaveBeenCalledWith(['p-1', 'p-2']);
        // ชื่อ trim เหมือนโค้ดเดิม (`${first} ${last}`.trim())
        expect(contacts).toEqual([{name: 'A B', email: 'a@x.com'}, {name: 'C D', email: 'c@x.com'}]);
    });

    it('Rule A: returns no contacts without asking users when there is no active admin', async () => {
        const profiles: IProfileContactRepository = {findContactsByIds: vi.fn()};

        expect(await new PlatformAdminListContactsOrchestrator(makeRepo([]), profiles).execute()).toEqual([]);
        expect(profiles.findContactsByIds).not.toHaveBeenCalled();
    });
});
