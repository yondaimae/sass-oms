import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {IResponseListRoom, RequestListRoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {RoomStatus} from "@/server/rooms/domain/entities/room.entity";

export class RoomListOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    async execute(command: RequestListRoomCommand): Promise<IResponseListRoom> {
        const room = await this.roomRepository.list(command);
        if (!room) {
            return {
                data: [],
                total: 0,
            }
        }
        const data = room.data.map((item) => ({
            id: item.id,
            name: item.name,
            baseRent: item.baseRent,
            status: item.status as RoomStatus,
            workspaceId: item.workSpaceId,
            roomTypeId: item.roomTypeId,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
        }))
        return {
            data,
            total: room.total,
        }
    }
}
