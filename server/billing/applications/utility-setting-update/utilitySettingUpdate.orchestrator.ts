import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {IMeterRateChangeRepository} from "@/server/billing/domain/contracts/meterRateChange.repository";
import {UtilitySettingEntity} from "@/server/billing/domain/entities/utilitySetting.entity";
import {UtilitySettingUpdateCommand} from "@/server/billing/applications/dto/utilitySetting.dto";
import {
    UtilityRateEffectiveMonthRequiredError,
    UtilitySettingChangedError,
} from "@/server/billing/domain/errors/utility.error";
import {formatUnitPrice} from "@/server/share/libs/money";

export interface UtilitySettingUpdateResult {
    id: string | undefined;
    previousUnitPrice: number;
    effectiveFromCycle: number | null;
    repricedCount: number;
}

const UTILITY_LABEL = {WATER: 'ค่าน้ำ', ELECTRIC: 'ค่าไฟ'} as const;

const nextCycle = ({cycleMonth, cycleYear}: { cycleMonth: number; cycleYear: number }) =>
    cycleMonth === 12 ? {cycleMonth: 1, cycleYear: cycleYear + 1} : {cycleMonth: cycleMonth + 1, cycleYear};

// อัตรามีเดือนที่เริ่มมีผล — เลือกเดือนล่าสุดที่จดมิเตอร์ = คิดราคาเลขของเดือนนั้นใหม่ (เฉพาะห้องที่บิลยังไม่เผยแพร่) ใน tx เดียวกับการเขียนอัตรา
// ทุก repository ต้องผูกกับ tx เดียวกัน (UtilitySettingUpdateUseCase) ดู docs/fix/billing/rate-change-flow.md
export class UtilitySettingUpdateOrchestrator {
    constructor(
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly invoiceRepository: Pick<IInvoiceRepository, 'findPublishedRoomIds'>,
        private readonly meterRateChangeRepository: IMeterRateChangeRepository,
    ) {
    }

    public async execute(command: UtilitySettingUpdateCommand, workSpaceId: string, actorId: string): Promise<UtilitySettingUpdateResult> {
        const head = await this.utilitySettingRepository.findChainHead(workSpaceId, command.type);
        if (!head || head.id !== command.id) throw new UtilitySettingChangedError();

        // หาเดือนเองใน tx — ไม่เชื่อเดือนจาก dialog (มีคนจดมิเตอร์เดือนใหม่ระหว่างเปิด dialog ได้)
        const latest = await this.meterRateChangeRepository.findLatestReadingCycle(workSpaceId, command.type);
        if (latest && !command.effectiveFrom) throw new UtilityRateEffectiveMonthRequiredError();

        const startsInLatest = command.effectiveFrom === 'LATEST_READING_MONTH';
        const start = latest ? (startsInLatest ? latest : nextCycle(latest)) : null;
        const effectiveFromCycle = start ? start.cycleYear * 100 + start.cycleMonth : null;
        const startLabel = start ? `${start.cycleMonth}/${start.cycleYear}` : null;

        const saved = await this.utilitySettingRepository.update(UtilitySettingEntity.create({
            id: command.id,
            workSpaceId,
            type: command.type,
            unitPrice: command.unitPrice,
            isActive: command.isActive,
            effectiveFromCycle,
            actorId,
            reason: startLabel
                ? `เริ่มใช้ ${startLabel} (${startsInLatest ? 'เดือนล่าสุดที่จดมิเตอร์' : 'เดือนถัดไป'})`
                : undefined,
        }));
        if (!saved) throw new UtilitySettingChangedError();

        let repricedCount = 0;
        // อัตราที่ปิดใช้งาน = ยังไม่ตั้งอัตรา — ไม่มีราคาใหม่ให้คิด เลขเดิมคงไว้
        if (latest && startsInLatest && command.isActive) {
            const excludeRoomIds = await this.invoiceRepository.findPublishedRoomIds(workSpaceId, latest.cycleMonth, latest.cycleYear);
            const result = await this.meterRateChangeRepository.repriceReadings({
                workSpaceId,
                type: command.type,
                cycleMonth: latest.cycleMonth,
                cycleYear: latest.cycleYear,
                newPrice: command.unitPrice,
                excludeRoomIds,
                reason: `เปลี่ยนอัตรา${UTILITY_LABEL[command.type]} ${formatUnitPrice(head.unitPrice)} → ${formatUnitPrice(command.unitPrice)} เริ่มใช้ ${startLabel}`,
                actorId,
            });
            repricedCount = result.repricedCount;
        }

        return {id: command.id, previousUnitPrice: head.unitPrice, effectiveFromCycle, repricedCount};
    }
}
