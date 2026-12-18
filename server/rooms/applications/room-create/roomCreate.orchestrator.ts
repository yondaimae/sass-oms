import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {ITenantLimitRepository} from "@/server/rooms/domain/contracts/tenantLimit.repository";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {RoomEntity} from "@/server/rooms/domain/entities/room.entity";
import {
    RoomLimitExceededError,
    RoomNameExistError,
    RoomPlanExpiredError,
    RoomSaveError,
} from "@/server/rooms/domain/errors/rooms.error";

export class RoomCreateOrchestrator {
    constructor(
        private readonly roomRepository: IRoomRepository,
        private readonly tenantLimitRepository: ITenantLimitRepository,
    ) {
    }

    async execute(command: RoomCommand) {
        const workSpaceId = command.workSpaceId as string;
        // tenantId มาจาก request context (action เติมให้) — นับข้ามทุก workspace ของ tenant โดยไม่ join
        const currentCount = await this.roomRepository.countByTenantId(command.tenantId as string);
        const {allowed, reason} = await this.tenantLimitRepository.checkCanCreateRoom({
            workSpaceId, currentCount, requestedCount: 1,
        });
        if (!allowed) {
            throw reason === 'TENANT_EXPIRED' ? new RoomPlanExpiredError() : new RoomLimitExceededError();
        }

        const roomExist = await this.roomRepository.findByName(command.name, workSpaceId);
        if (roomExist) {
            throw new RoomNameExistError();
        }
        const roomEntity = RoomEntity.create({
            ...command,
        })
        const room = await this.roomRepository.create(roomEntity);
        if (!room) {
            throw new RoomSaveError();
        }
        return room.id;
    }
}
