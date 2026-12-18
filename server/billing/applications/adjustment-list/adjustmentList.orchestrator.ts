import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {
    IResponseListAdjustmentWithLock,
    RequestListAdjustmentCommand
} from "@/server/billing/applications/dto/adjustment.dto";
import {AdjustmentEditableGuardService} from "@/server/billing/domain/services/adjustmentEditableGuard.service";

export class AdjustmentListOrchestrator {
    constructor(
        private readonly adjustmentRepository: IAdjustmentRepository,
        private readonly adjustmentEditableGuard: AdjustmentEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RequestListAdjustmentCommand): Promise<IResponseListAdjustmentWithLock> {
        // ซ่อนรายการของห้องที่ถูกลบ — เดิม join room.deletedAt ใน repository (phase 5b)
        const liveRoomIds = await this.roomRepository.findLiveIdsByWorkSpaceId(command.filter?.workSpaceId as string);
        const list = await this.adjustmentRepository.list(command, liveRoomIds);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }
        const workSpaceId = command.filter?.workSpaceId as string;
        const data = await Promise.all(list.data.map(async (item) => ({
            id: item.id,
            roomId: item.roomId,
            workSpaceId: item.workSpaceId,
            name: item.name,
            amount: item.amount,
            type: item.type,
            startMonth: item.startMonth,
            endMonth: item.endMonth,
            createdAt: item.createdAt,
            lockedUntilMonth: await this.adjustmentEditableGuard.findLockedUntilMonth(workSpaceId, item.startMonth, item.endMonth),
        })));
        return {
            data,
            total: list.total,
        };
    }
}
