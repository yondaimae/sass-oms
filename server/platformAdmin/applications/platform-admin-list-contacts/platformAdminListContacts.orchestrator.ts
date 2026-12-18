import {IPlatformAdminRepository, PlatformAdminContact} from "@/server/platformAdmin/domain/repositories/platformAdmin.repository";
import {IProfileContactRepository} from "@/server/platformAdmin/domain/contracts/profileContact.repository";

export class PlatformAdminListContactsOrchestrator {
    constructor(
        private readonly platformAdminRepository: IPlatformAdminRepository,
        private readonly profileContactRepository: IProfileContactRepository,
    ) {
    }

    // ชื่อ/อีเมลมาจาก users ผ่าน Public Service (ถอดรหัสแล้ว) แทนการ join Profile (phase 6, docs/fix/architecture/phase6-boundary-closeout.md)
    async execute(): Promise<PlatformAdminContact[]> {
        const ids = await this.platformAdminRepository.listActiveProfileIds();
        if (ids.length === 0) return [];
        const contacts = await this.profileContactRepository.findContactsByIds(ids);
        return contacts.map((contact) => ({name: contact.name.trim(), email: contact.email}));
    }
}
