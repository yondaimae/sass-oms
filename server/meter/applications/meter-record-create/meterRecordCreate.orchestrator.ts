import {
    IMeterRecordRepository,
    meterChainKey,
    MeterCorrectionLog,
} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterChainService} from "@/server/meter/domain/services/meterChain.service";
import {planMeterCascades, writeMeterCascades} from "@/server/meter/applications/meter-chain/meterChainCascade";
import {MeterRecordEntity} from "@/server/meter/domain/entities/meterRecord.entity";
import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {IBillingConfigRepository} from "@/server/meter/domain/contracts/billingConfig.repository";
import {
    MeterRecordBatchCreatedError,
    MeterRecordCutOffDayError,
    MeterRecordEmptyCommandError,
    MeterRecordMixedCycleError,
    MeterSetupIncompleteError,
    MeterUtilityRateNotConfiguredError,
} from "@/server/meter/domain/errors/meter.error";
import {IRoomRepository} from "@/server/meter/domain/contracts/rooms.repository";
import {IUtilitySettingRepository} from "@/server/meter/domain/contracts/utilitySetting.repository";
import {ISetupStatusRepository} from "@/server/meter/domain/contracts/setupStatus.repository";
import {MeterEditableGuardService} from "@/server/meter/domain/services/meterEditableGuard.service";
import {roundMoney} from "@/server/share/libs/money";
import {isCycleOpen} from "@/server/share/libs/billingMonth";

const REASON_INITIAL = 'บันทึกประจำเดือน';
const REASON_CORRECTION = 'แก้ไขข้อมูล';

export class MeterRecordCreateOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly meterEditableGuard: MeterEditableGuardService,
        private readonly setupStatus: ISetupStatusRepository,
        private readonly meterChain: MeterChainService = new MeterChainService(),
    ) {
    }

    // คืนค่าก่อน/หลังของทุกแถวที่ถูกแทนที่ (รวมเลขเดือนถัดไปที่เลื่อนตาม) ให้ usecase log ตาม BR-56
    // ผู้เรียก (usecase) เปิด transaction — แถวเดือนนี้กับแถวที่เลื่อนต้องเขียนพร้อมกัน ดู docs/fix/meter/meter-reading-correction.md
    public async execute(commands: MeterRecordCommand[], workSpaceId: string, actorId: string): Promise<MeterCorrectionLog[]> {
        if (commands.length === 0) throw new MeterRecordEmptyCommandError();
        // BR-40 — ตั้งค่าครั้งแรกไม่ครบ จดมิเตอร์ไม่ได้ (กันที่ server ไม่ใช่แค่ redirect) ดู docs/fix/business-rules/phase1-br-fixes.md
        if (!await this.setupStatus.isSetupComplete(workSpaceId)) throw new MeterSetupIncompleteError();

        const {cycleMonth, cycleYear} = commands[0];
        // 1 request = 1 cycle — guard/findActiveByCycle ด้านล่างทำงานกับ cycle ของ commands[0] เท่านั้น ถ้าปนกัน command
        // หลังตัวแรกจะข้าม billing lock และไม่ปิดแถวเดิม ดู docs/fix/meter/meter-record-write-integrity.md
        if (commands.some(c => c.cycleMonth !== cycleMonth || c.cycleYear !== cycleYear)) {
            throw new MeterRecordMixedCycleError();
        }
        const requestedRoomIds = [...new Set(commands.map(c => c.roomId))];
        await this.meterEditableGuard.assertEditable(workSpaceId, cycleMonth, cycleYear, requestedRoomIds);

        // เดือนที่จดเปิดตั้งแต่วันตัดรอบของเดือนนั้น (ไม่ใช่วันที่ของวันนี้) ดู docs/fix/billing/record-and-bill-after-cutoff.md
        const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
        if (!isCycleOpen(cutOffDay, cycleMonth, cycleYear, new Date())) {
            throw new MeterRecordCutOffDayError();
        }

        const validRoomIds = await this.roomRepository.findExistByIds(requestedRoomIds, workSpaceId);

        const types = [...new Set(commands.map(c => c.type))];
        const utilityPriceMap = new Map<string, number>();
        for (const type of types) {
            // อัตราของเดือนที่จด (ไม่ใช่อัตราวันนี้) — ทั้งจดครั้งแรกและแก้ ดู docs/fix/billing/rate-change-flow.md Rule B
            const setting = await this.utilitySettingRepository.findForCycle(workSpaceId, type, cycleMonth, cycleYear);
            // BR-51 — ประเภทที่ยังไม่ตั้งอัตราจดไม่ได้ (ไม่ใช้ราคาที่หน้าเว็บส่งมา) ดู docs/fix/business-rules/phase1-br-fixes.md
            if (!setting) throw new MeterUtilityRateNotConfiguredError();
            utilityPriceMap.set(type, setting.unitPrice);
        }

        const activeList = await this.meterRecordRepository.findActiveByCycle(workSpaceId, cycleMonth, cycleYear);
        const previousActiveMap = new Map(activeList.map((record) => [meterChainKey(record.roomId, record.type), record]));

        // ห่วงโซ่เป็นของ server: มีเลขก่อนหน้า → เลขครั้งก่อนต้องเท่าเลขนั้น (ไม่ตรง = หน้าเว็บเก่า → ปฏิเสธทั้งคำขอ); ไม่มี = เลขแรก ใช้เลขที่กรอก
        // ดู docs/fix/meter/meter-reading-correction.md Rule A/B
        const validCommands = commands.filter(cmd => validRoomIds.includes(cmd.roomId));
        const neighbours = await this.meterRecordRepository.findChainNeighbours(
            workSpaceId, [...new Set(validCommands.map(cmd => cmd.roomId))], cycleMonth, cycleYear,
        );

        const entities = validCommands.map(cmd => {
            const chain = neighbours.get(meterChainKey(cmd.roomId, cmd.type));
            const prevReading = this.meterChain.resolvePrevReading(cmd.prevReading, chain?.previous ?? null);
            const unitPrice = utilityPriceMap.get(cmd.type)!;
            const totalAmount = roundMoney((cmd.currReading - prevReading) * unitPrice, 2);
            const referenceId = previousActiveMap.get(meterChainKey(cmd.roomId, cmd.type))?.id ?? null;
            const reason = referenceId ? REASON_CORRECTION : REASON_INITIAL;
            return MeterRecordEntity.create({
                ...cmd,
                prevReading,
                workSpaceId,
                unitPrice,
                totalAmount,
                cycleMonth: cmd.cycleMonth,
                cycleYear: cmd.cycleYear,
                isActive: true,
                reason,
                referenceId,
                actorId,
                id: undefined
            });
        });

        if (entities.length === 0) return [];

        // เลขเดือนนี้เปลี่ยน → เลื่อนเลขครั้งก่อนของเลขถัดไป (BR-58) — ตรวจก่อนเขียนอะไรเลย
        const cascadePlan = await planMeterCascades(this.meterChain, this.meterEditableGuard, workSpaceId, actorId,
            entities.map((entity) => ({
                newCurr: entity.currReading,
                next: neighbours.get(meterChainKey(entity.roomId, entity.type))?.next ?? null,
            })));

        const created = await this.meterRecordRepository.createManyMeterRecord(entities);
        if (created === null) throw new MeterRecordBatchCreatedError();

        const replacedIds = entities
            .map(e => e.referenceId)
            .filter((id): id is string => id !== null);
        if (replacedIds.length > 0) {
            await this.meterRecordRepository.deactivateByIds(replacedIds);
        }

        const cascaded = await writeMeterCascades(this.meterRecordRepository, cascadePlan);

        // จับคู่แถวใหม่กับแถวเดิมด้วย referenceId (natural key) ไม่ใช่ลำดับที่ createManyAndReturn คืน
        const replacedById = new Map(activeList.map((record) => [record.id, record]));
        const corrections: MeterCorrectionLog[] = created
            .filter((entity) => entity.referenceId !== null && replacedById.has(entity.referenceId))
            .map((entity) => {
                const old = replacedById.get(entity.referenceId as string)!;
                return {
                    meterReadingId: entity.id as string,
                    replacedId: old.id,
                    roomId: entity.roomId,
                    type: entity.type,
                    cycleMonth: entity.cycleMonth,
                    cycleYear: entity.cycleYear,
                    cascade: false,
                    before: {prevReading: old.prevReading, currReading: old.currReading, totalAmount: old.totalAmount},
                    after: {prevReading: entity.prevReading, currReading: entity.currReading, totalAmount: entity.totalAmount as number},
                };
            });
        return [...corrections, ...cascaded];
    }
}
