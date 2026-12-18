import {IPlatformAdminRepository} from "@/server/platformAdmin/domain/repositories/platformAdmin.repository";

// ตอบว่า "เป็น platform admin ไหม" เป็น boolean — ต่างจาก PlatformAdminCheckOrchestrator ที่ throw เมื่อไม่ใช่ (ใช้ guard action)
// ตัวนี้ไว้ให้ UI ตัดสินใจ (เช่น redirect หน้าแรกของ admin ไป /admin) จึงไม่ถือว่า "ไม่ใช่ admin" เป็น error
export class PlatformAdminStatusOrchestrator {
    constructor(private readonly platformAdminRepository: IPlatformAdminRepository) {
    }

    async execute(profileId: string): Promise<boolean> {
        return this.platformAdminRepository.isPlatformAdmin(profileId);
    }
}
