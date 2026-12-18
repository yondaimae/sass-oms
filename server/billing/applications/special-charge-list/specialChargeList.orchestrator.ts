import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {
    IResponseListSpecialChargeWithLock,
    RequestListSpecialChargeCommand
} from "@/server/billing/applications/dto/specialCharge.dto";
import {SpecialChargeEditableGuardService} from "@/server/billing/domain/services/specialChargeEditableGuard.service";

export class SpecialChargeListOrchestrator {
    constructor(
        private readonly specialChargeRepository: ISpecialChargeRepository,
        private readonly specialChargeEditableGuard: SpecialChargeEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RequestListSpecialChargeCommand): Promise<IResponseListSpecialChargeWithLock> {
        // ซ่อนรายการของห้องที่ถูกลบ — เดิม join room.deletedAt ใน repository (phase 5b)
        const liveRoomIds = await this.roomRepository.findLiveIdsByWorkSpaceId(command.filter?.workSpaceId as string);
        const list = await this.specialChargeRepository.list(command, liveRoomIds);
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
            description: item.description,
            amount: item.amount,
            isPaid: item.isPaid,
            occurredAt: item.occurredAt,
            createdAt: item.createdAt,
            isLocked: await this.specialChargeEditableGuard.isLocked(workSpaceId, item.occurredAt as Date),
        })));
        return {
            data,
            total: list.total,
        };
    }
}
