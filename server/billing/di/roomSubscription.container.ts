import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {
    RoomSubscriptionPrismaRepository
} from "@/server/billing/infrastructure/prisma/roomSubscription.prisma.repository";
import {
    RoomSubscriptionCreateOrchestrator
} from "@/server/billing/applications/room-subscription-create/roomSubscriptionCreate.orchestrator";
import {
    RoomSubscriptionCreateUseCase
} from "@/server/billing/applications/room-subscription-create/roomSubscriptionCreate.usecase";
import {
    RoomSubscriptionListOrchestrator
} from "@/server/billing/applications/room-subscription-list/roomSubscriptionList.orchestrator";
import {
    RoomSubscriptionListUseCase
} from "@/server/billing/applications/room-subscription-list/roomSubscriptionList.usecase";
import {
    RoomSubscriptionUpdateOrchestrator
} from "@/server/billing/applications/room-subscription-update/roomSubscriptionUpdate.orchestrator";
import {
    RoomSubscriptionUpdateUseCase
} from "@/server/billing/applications/room-subscription-update/roomSubscriptionUpdate.usecase";
import {
    RoomSubscriptionDeleteOrchestrator
} from "@/server/billing/applications/room-subscription-delete/roomSubscriptionDelete.orchestrator";
import {
    RoomSubscriptionDeleteUseCase
} from "@/server/billing/applications/room-subscription-delete/roomSubscriptionDelete.usecase";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {RoomSubscriptionEditableGuardService} from "@/server/billing/domain/services/roomSubscriptionEditableGuard.service";
import {
    RoomSubscriptionGroupCreateOrchestrator
} from "@/server/billing/applications/room-subscription-group-create/roomSubscriptionGroupCreate.orchestrator";
import {
    RoomSubscriptionGroupCreateUseCase
} from "@/server/billing/applications/room-subscription-group-create/roomSubscriptionGroupCreate.usecase";
import {
    RoomSubscriptionGroupUpdateOrchestrator
} from "@/server/billing/applications/room-subscription-group-update/roomSubscriptionGroupUpdate.orchestrator";
import {
    RoomSubscriptionGroupUpdateUseCase
} from "@/server/billing/applications/room-subscription-group-update/roomSubscriptionGroupUpdate.usecase";
import {
    RoomSubscriptionGroupOptionsOrchestrator
} from "@/server/billing/applications/room-subscription-group-options/roomSubscriptionGroupOptions.orchestrator";
import {
    RoomSubscriptionGroupOptionsUseCase
} from "@/server/billing/applications/room-subscription-group-options/roomSubscriptionGroupOptions.usecase";

export const roomSubscriptionContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const roomSubscriptionPrismaRepository = new RoomSubscriptionPrismaRepository(prisma);
    const billingCycleRepo = new BillingCyclePrismaRepository(prisma);
    const roomRepository = roomPublicService(); // implements IRoomRepository (ของ billing) — phase 5b
    // Domain Services
    const roomSubscriptionEditableGuard = new RoomSubscriptionEditableGuardService(billingCycleRepo);
    // Application Layer
    const roomSubscriptionCreateOrchestrator = new RoomSubscriptionCreateOrchestrator(roomSubscriptionPrismaRepository, roomRepository);
    const roomSubscriptionCreateUseCase = new RoomSubscriptionCreateUseCase(roomSubscriptionCreateOrchestrator, logger);
    const roomSubscriptionListOrchestrator = new RoomSubscriptionListOrchestrator(roomSubscriptionPrismaRepository, roomSubscriptionEditableGuard, roomRepository);
    const roomSubscriptionListUseCase = new RoomSubscriptionListUseCase(roomSubscriptionListOrchestrator, logger);
    const roomSubscriptionUpdateOrchestrator = new RoomSubscriptionUpdateOrchestrator(roomSubscriptionPrismaRepository, roomSubscriptionEditableGuard, roomRepository);
    const roomSubscriptionUpdateUseCase = new RoomSubscriptionUpdateUseCase(roomSubscriptionUpdateOrchestrator, logger);
    const roomSubscriptionDeleteOrchestrator = new RoomSubscriptionDeleteOrchestrator(roomSubscriptionPrismaRepository, roomSubscriptionEditableGuard);
    const roomSubscriptionDeleteUseCase = new RoomSubscriptionDeleteUseCase(roomSubscriptionDeleteOrchestrator, logger);
    const roomSubscriptionGroupCreateOrchestrator = new RoomSubscriptionGroupCreateOrchestrator(roomSubscriptionPrismaRepository, roomRepository);
    const roomSubscriptionGroupCreateUseCase = new RoomSubscriptionGroupCreateUseCase(roomSubscriptionGroupCreateOrchestrator, logger);
    const roomSubscriptionGroupUpdateOrchestrator = new RoomSubscriptionGroupUpdateOrchestrator(roomSubscriptionPrismaRepository, roomSubscriptionEditableGuard, roomRepository);
    const roomSubscriptionGroupUpdateUseCase = new RoomSubscriptionGroupUpdateUseCase(roomSubscriptionGroupUpdateOrchestrator, logger);
    const roomSubscriptionGroupOptionsOrchestrator = new RoomSubscriptionGroupOptionsOrchestrator(roomSubscriptionPrismaRepository, roomRepository);
    const roomSubscriptionGroupOptionsUseCase = new RoomSubscriptionGroupOptionsUseCase(roomSubscriptionGroupOptionsOrchestrator, logger);
    return {
        roomSubscriptionCreateUseCase,
        roomSubscriptionGroupOptionsUseCase,
        roomSubscriptionListUseCase,
        roomSubscriptionUpdateUseCase,
        roomSubscriptionDeleteUseCase,
        roomSubscriptionGroupCreateUseCase,
        roomSubscriptionGroupUpdateUseCase,
    }
};
