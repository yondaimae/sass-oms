import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {
    IResponseListRoomSubscriptionWithLock,
    RequestListRoomSubscriptionCommand
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {RoomSubscriptionEditableGuardService} from "@/server/billing/domain/services/roomSubscriptionEditableGuard.service";

export class RoomSubscriptionListOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomSubscriptionEditableGuard: RoomSubscriptionEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RequestListRoomSubscriptionCommand): Promise<IResponseListRoomSubscriptionWithLock> {
        // ซ่อนรายการของห้องที่ถูกลบ — เดิม join room.deletedAt ใน repository (phase 5b)
        const liveRoomIds = await this.roomRepository.findLiveIdsByWorkSpaceId(command.filter?.workSpaceId as string);
        const list = await this.roomSubscriptionRepository.list(command, liveRoomIds);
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
            isActive: item.isActive,
            createdAt: item.createdAt,
            isLocked: await this.roomSubscriptionEditableGuard.isLocked(workSpaceId, item.createdAt as Date),
        })));
        return {
            data,
            total: list.total,
        };
    }
}
