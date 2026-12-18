import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {RoomPrismaRepository} from "@/server/rooms/infrastructure/prisma/room.prisma.repository";
import {RoomCreateOrchestrator} from "@/server/rooms/applications/room-create/roomCreate.orchestrator";
import {RoomCreateUseCase} from "@/server/rooms/applications/room-create/roomCreate.usecase";
import {RoomListUseCase} from "@/server/rooms/applications/room-list/roomList.usecase";
import {RoomListOrchestrator} from "@/server/rooms/applications/room-list/roomList.orchestrator";
import {RoomUpdateOrchestrator} from "@/server/rooms/applications/room-update/roomUpdate.orchestrator";
import {RoomUpdateUseCase} from "@/server/rooms/applications/room-update/roomUpdate.usecase";
import {RoomDeleteOrchestrator} from "@/server/rooms/applications/room-delete/roomDelete.orchestrator";
import {RoomDeleteUseCase} from "@/server/rooms/applications/room-delete/roomDelete.usecase";
import {RoomBatchCreateOrchestrator} from "@/server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator";
import {RoomBatchCreateUseCase} from "@/server/rooms/applications/room-batch-create/roomBatchCreate.usecase";
import {RoomBatchGenerateService} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {tenantLimitPublicService} from "@/server/tenant/di/tenantLimitPublic.container";

export const roomContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const roomRepository = new RoomPrismaRepository(prisma);
    const tenantLimitRepository = tenantLimitPublicService();
    // Application Layer
    const roomCreateOrchestrator = new RoomCreateOrchestrator(roomRepository, tenantLimitRepository);
    const roomCreateUseCase = new RoomCreateUseCase(roomCreateOrchestrator, logger);
    const roomListOrchestrator = new RoomListOrchestrator(roomRepository);
    const roomListUseCase = new RoomListUseCase(roomListOrchestrator, logger);
    const roomUpdateOrchestrator = new RoomUpdateOrchestrator(roomRepository);
    const roomUpdateUseCase = new RoomUpdateUseCase(roomUpdateOrchestrator, logger);
    const roomDeleteOrchestrator = new RoomDeleteOrchestrator(roomRepository);
    const roomDeleteUseCase = new RoomDeleteUseCase(roomDeleteOrchestrator, logger);
    const roomBatchCreateOrchestrator = new RoomBatchCreateOrchestrator(roomRepository, new RoomBatchGenerateService(), tenantLimitRepository);
    const roomBatchCreateUseCase = new RoomBatchCreateUseCase(roomBatchCreateOrchestrator, logger);

    return {
        roomCreateUseCase,
        roomListUseCase,
        roomUpdateUseCase,
        roomDeleteUseCase,
        roomBatchCreateUseCase,
    }
}
