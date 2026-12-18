import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {IMeterRateChangeRepository} from "@/server/billing/domain/contracts/meterRateChange.repository";
import {UtilityRateChangePreview} from "@/server/billing/applications/dto/utilitySetting.dto";

export interface UtilityRateChangePreviewReadCommand {
    workSpaceId: string;
    type: 'ELECTRIC' | 'WATER';
    unitPrice: number;
}

// ข้อมูลของ dialog "อัตราใหม่นี้เริ่มใช้เดือนไหน?" — null = ยังไม่มีเลขมิเตอร์ ไม่ต้องถาม (docs/fix/billing/rate-change-flow.md Rule C)
// ตัวเลขเป็นแค่ข้อมูลประกอบ — ตอนบันทึก UtilitySettingUpdateOrchestrator หาเดือน/ห้องใหม่เองใน tx
export class UtilityRateChangePreviewReadOrchestrator {
    constructor(
        private readonly invoiceRepository: Pick<IInvoiceRepository, 'findPublishedRoomIds'>,
        private readonly meterRateChangeRepository: IMeterRateChangeRepository,
    ) {
    }

    async execute(command: UtilityRateChangePreviewReadCommand): Promise<UtilityRateChangePreview | null> {
        const latest = await this.meterRateChangeRepository.findLatestReadingCycle(command.workSpaceId, command.type);
        if (!latest) return null;

        const excludeRoomIds = await this.invoiceRepository.findPublishedRoomIds(command.workSpaceId, latest.cycleMonth, latest.cycleYear);
        const {readingCount, roomCount} = await this.meterRateChangeRepository.countRepriceable({
            workSpaceId: command.workSpaceId,
            type: command.type,
            cycleMonth: latest.cycleMonth,
            cycleYear: latest.cycleYear,
            newPrice: command.unitPrice,
            excludeRoomIds,
        });
        return {...latest, repriceCount: readingCount, roomCount};
    }
}
