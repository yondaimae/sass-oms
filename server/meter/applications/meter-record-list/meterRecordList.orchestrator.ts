import {IMeterRecordRepository} from "@/server/meter/domain/repositories/meterRecord.repository";
import {IResponseListMeterRecord, RequestListMeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {IRoomRepository} from "@/server/meter/domain/contracts/rooms.repository";

export class MeterRecordListOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RequestListMeterRecordCommand): Promise<IResponseListMeterRecord> {
        // ซ่อนมิเตอร์ของห้องที่ถูกลบ — เดิม join room.deletedAt ใน repository (phase 4, docs/fix/architecture/phase4-meter-boundary.md)
        const liveRoomIds = await this.roomRepository.findLiveIdsByWorkSpaceId(command.filter.workSpaceId);
        const list = await this.meterRecordRepository.list(command, liveRoomIds);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }
        const data = list.data.map((item) => ({
            id: item.id,
            roomId: item.roomId,
            type: item.type,
            prevReading: item.prevReading,
            currReading: item.currReading,
            unitPrice: item.unitPrice,
            totalAmount: item.totalAmount,
            cycleMonth: item.cycleMonth,
            cycleYear: item.cycleYear,
            isActive: item.isActive,
            reason: item.reason,
            referenceId: item.referenceId,
            actorId: item.actorId,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            deletedAt: item.deletedAt,
        }));
        return {
            data,
            total: list.total,
        };
    }
}
