import {IMeterRecordRepository} from "@/server/meter/domain/repositories/meterRecord.repository";

export class MeterReadingFindByCycleOrchestrator {
    constructor(private readonly meterRecordRepository: IMeterRecordRepository) {
    }

    execute(workSpaceId: string, roomId: string[], cycleMonth: number, cycleYear: number) {
        return this.meterRecordRepository.findByCycle(workSpaceId, roomId, cycleMonth, cycleYear);
    }
}
