import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";

export class RoomFindExistOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    execute(ids: string[], workSpaceId: string) {
        return this.roomRepository.findExistByIds(ids, workSpaceId);
    }
}
