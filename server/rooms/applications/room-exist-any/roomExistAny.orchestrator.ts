import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";

export class RoomExistAnyOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    execute(workSpaceId: string): Promise<boolean> {
        return this.roomRepository.existsByWorkSpaceId(workSpaceId);
    }
}
