import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";

export class RoomFindOccupiedOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    execute(ids: string[], workSpaceId: string) {
        return this.roomRepository.findOccupiedByIds(ids, workSpaceId);
    }
}
