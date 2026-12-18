import {IMeterRecordRepository, MeterRepriceScope} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterRecordEntity} from "@/server/meter/domain/entities/meterRecord.entity";

export type MeterRepriceableCountReadCommand = MeterRepriceScope;

// เลขที่ราคาจะเปลี่ยนจริง — ห้องที่บิลเผยแพร่แล้วและเลขที่ราคาเท่าอัตราใหม่อยู่แล้วไม่นับ
// ใช้ร่วมกับ MeterReadingRepriceOrchestrator เพื่อให้ตัวเลขใน dialog ตรงกับที่เขียนจริง
export const selectRepriceable = (readings: MeterRecordEntity[], scope: MeterRepriceScope): MeterRecordEntity[] => {
    const excluded = new Set(scope.excludeRoomIds);
    return readings.filter((reading) => !excluded.has(reading.roomId) && reading.unitPrice !== scope.newPrice);
};

export class MeterRepriceableCountReadOrchestrator {
    constructor(private readonly repository: IMeterRecordRepository) {
    }

    async execute(command: MeterRepriceableCountReadCommand): Promise<{ readingCount: number; roomCount: number }> {
        const readings = await this.repository.findActiveByCycleAndType(command.workSpaceId, command.type, command.cycleMonth, command.cycleYear);
        const repriceable = selectRepriceable(readings, command);
        return {readingCount: repriceable.length, roomCount: new Set(repriceable.map((r) => r.roomId)).size};
    }
}
