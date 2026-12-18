import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {RoomEntity} from "@/server/rooms/domain/entities/room.entity";
import {RoomNameExistError, RoomSaveError} from "@/server/rooms/domain/errors/rooms.error";

export class RoomUpdateOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {
    }

    async execute(command: RoomCommand) {
        const roomExist = await this.roomRepository.findByName(command.name, command.workSpaceId as string);
        if (roomExist && roomExist.id !== command.id) {
            throw new RoomNameExistError();
        }
        const roomEntity = RoomEntity.create({
            ...command,
        })
        const room = await this.roomRepository.update(roomEntity);
        if (!room) {
            throw new RoomSaveError();
        }
        return room.id;
    }
}
