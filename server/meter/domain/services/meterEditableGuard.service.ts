import {IBillingCycleUpdateRepository} from "@/server/meter/domain/contracts/billingCycleUpdate.repository";
import {MeterRecordBillingCycleLockedError} from "@/server/meter/domain/errors/meter.error";

export class MeterEditableGuardService {
    constructor(
        private readonly billingCycleRepository: IBillingCycleUpdateRepository,
    ) {
    }

    // ล็อกต่อห้อง: ห้องที่มีบิล live ในเดือนนั้นแก้มิเตอร์ผ่าน Edit Invoice เท่านั้น — ลบบิลร่างของห้อง (หรือทั้งรอบ) แล้วจดใหม่ได้
    // ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule G
    public async assertEditable(workSpaceId: string, cycleMonth: number, cycleYear: number, roomIds: string[]): Promise<void> {
        const invoiced = new Set(await this.billingCycleRepository.findRoomIdsWithLiveInvoice(workSpaceId, cycleMonth, cycleYear));
        if (roomIds.some((roomId) => invoiced.has(roomId))) throw new MeterRecordBillingCycleLockedError();
    }

    // ห้องที่มีบิล live ในเดือนนั้น — ใช้ตรวจเดือนของเลขถัดไปก่อนเลื่อนเลขครั้งก่อนให้ (BR-58) ดู docs/fix/meter/meter-reading-correction.md
    public async findLockedRoomIds(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<string[]> {
        return this.billingCycleRepository.findRoomIdsWithLiveInvoice(workSpaceId, cycleMonth, cycleYear);
    }
}
