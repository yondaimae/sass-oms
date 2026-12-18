import {IMeterRecordRepository, MeterRepriceScope} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterRecordEntity} from "@/server/meter/domain/entities/meterRecord.entity";
import {MeterRecordBatchCreatedError} from "@/server/meter/domain/errors/meter.error";
import {selectRepriceable} from "@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.orchestrator";

export interface MeterReadingRepriceCommand extends MeterRepriceScope {
    reason: string;
    actorId: string;
}

// คิดราคาเลขของเดือนนั้นใหม่ตามอัตราใหม่ (docs/fix/billing/rate-change-flow.md Rule A / D)
// เลขมิเตอร์ append-only: เขียนเวอร์ชันใหม่ที่ชี้ referenceId ไปแถวเดิม แล้วปิดแถวเดิม —
// ผู้เรียกต้องห่อ transaction (ผ่าน meterReadingPublicService(tx)) ให้ atomic กับการเปลี่ยนอัตรา
export class MeterReadingRepriceOrchestrator {
    constructor(private readonly repository: IMeterRecordRepository) {
    }

    async execute(command: MeterReadingRepriceCommand): Promise<{ repricedCount: number }> {
        const readings = await this.repository.findActiveByCycleAndType(command.workSpaceId, command.type, command.cycleMonth, command.cycleYear);
        const repriceable = selectRepriceable(readings, command);
        if (repriceable.length === 0) return {repricedCount: 0};

        const versions = repriceable.map((old) => MeterRecordEntity.create({
            roomId: old.roomId,
            workSpaceId: old.workSpaceId,
            type: old.type,
            prevReading: old.prevReading,
            currReading: old.currReading,
            unitPrice: command.newPrice,
            cycleMonth: old.cycleMonth,
            cycleYear: old.cycleYear,
            isActive: true,
            reason: command.reason,
            referenceId: old.id ?? null,
            actorId: command.actorId,
        }));

        const created = await this.repository.createManyMeterRecord(versions);
        if (!created) throw new MeterRecordBatchCreatedError();

        await this.repository.deactivateByIds(repriceable.map((old) => old.id!));
        return {repricedCount: created.length};
    }
}
