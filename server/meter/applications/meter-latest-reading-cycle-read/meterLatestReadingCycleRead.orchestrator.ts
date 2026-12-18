import {IMeterRecordRepository} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterRecordUtilityType} from "@/server/meter/domain/entities/meterRecord.entity";

export interface MeterLatestReadingCycleReadCommand {
    workSpaceId: string;
    type: MeterRecordUtilityType;
}

// "เดือนนี้" ของการเปลี่ยนอัตรา = เดือนล่าสุดที่มีเลขมิเตอร์ (docs/fix/billing/rate-change-flow.md D1)
export class MeterLatestReadingCycleReadOrchestrator {
    constructor(private readonly repository: IMeterRecordRepository) {
    }

    execute(command: MeterLatestReadingCycleReadCommand): ReturnType<IMeterRecordRepository['findLatestActiveCycle']> {
        return this.repository.findLatestActiveCycle(command.workSpaceId, command.type);
    }
}
