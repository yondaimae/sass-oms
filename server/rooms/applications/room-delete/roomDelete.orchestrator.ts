import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class RoomDeleteOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    async execute(command: DeleteIdCommand, workSpaceId: string) {
        const room = await this.roomRepository.softDelete(command, workSpaceId);
        if (!room) {
            throw new Error('Failed to delete room');
        }
    }
}
