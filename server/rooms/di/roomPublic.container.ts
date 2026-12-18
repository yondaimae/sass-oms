import {RoomPrismaRepository} from "@/server/rooms/infrastructure/prisma/room.prisma.repository";
import {RoomFindOccupiedOrchestrator} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.orchestrator";
import {RoomFindOccupiedUseCase} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.usecase";
import {RoomFindExistOrchestrator} from "@/server/rooms/applications/room-find-exist/roomFindExist.orchestrator";
import {RoomFindExistUseCase} from "@/server/rooms/applications/room-find-exist/roomFindExist.usecase";
import {RoomExistAnyOrchestrator} from "@/server/rooms/applications/room-exist-any/roomExistAny.orchestrator";
import {RoomExistAnyUseCase} from "@/server/rooms/applications/room-exist-any/roomExistAny.usecase";
import {RoomFindLiveIdsOrchestrator} from "@/server/rooms/applications/room-find-live-ids/roomFindLiveIds.orchestrator";
import {RoomFindLiveIdsUseCase} from "@/server/rooms/applications/room-find-live-ids/roomFindLiveIds.usecase";
import {RoomFindLiveRentsOrchestrator} from "@/server/rooms/applications/room-find-live-rents/roomFindLiveRents.orchestrator";
import {RoomFindLiveRentsUseCase} from "@/server/rooms/applications/room-find-live-rents/roomFindLiveRents.usecase";
import {RoomFindNamesOrchestrator} from "@/server/rooms/applications/room-find-names/roomFindNames.orchestrator";
import {RoomFindNamesUseCase} from "@/server/rooms/applications/room-find-names/roomFindNames.usecase";
import {RoomCountByTenantOrchestrator} from "@/server/rooms/applications/room-count-by-tenant/roomCountByTenant.orchestrator";
import {RoomCountByTenantUseCase} from "@/server/rooms/applications/room-count-by-tenant/roomCountByTenant.usecase";
import {RoomPublicService} from "@/server/rooms/infrastructure/services/roomPublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";

export const roomPublicService = () => {
    const logger = new WinstonLogger();
    const roomRepository = new RoomPrismaRepository(prisma);
    const roomFindOccupiedUseCase = new RoomFindOccupiedUseCase(new RoomFindOccupiedOrchestrator(roomRepository), logger);
    const roomFindExistUseCase = new RoomFindExistUseCase(new RoomFindExistOrchestrator(roomRepository), logger);
    const roomExistAnyUseCase = new RoomExistAnyUseCase(new RoomExistAnyOrchestrator(roomRepository), logger);
    const roomFindLiveIdsUseCase = new RoomFindLiveIdsUseCase(new RoomFindLiveIdsOrchestrator(roomRepository), logger);
    const roomFindLiveRentsUseCase = new RoomFindLiveRentsUseCase(new RoomFindLiveRentsOrchestrator(roomRepository), logger);
    const roomFindNamesUseCase = new RoomFindNamesUseCase(new RoomFindNamesOrchestrator(roomRepository), logger);
    return new RoomPublicService(
        roomFindOccupiedUseCase, roomFindExistUseCase, roomExistAnyUseCase, roomFindLiveIdsUseCase,
        roomFindLiveRentsUseCase, roomFindNamesUseCase,
        new RoomCountByTenantUseCase(new RoomCountByTenantOrchestrator(roomRepository), logger),
    );
};
