import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PackTypePrismaRepository} from "@/server/catalog/infrastructure/prisma/packType.prisma.repository";
import {
    PackTypeHasActiveCheckOrchestrator
} from "@/server/catalog/applications/pack-type-has-active-check/packTypeHasActiveCheck.orchestrator";
import {
    PackTypeHasActiveCheckUseCase
} from "@/server/catalog/applications/pack-type-has-active-check/packTypeHasActiveCheck.usecase";
import {PackTypePublicService} from "@/server/catalog/infrastructure/services/packTypePublic.service";

// B3 — composition root ของ PackTypePublicService (read-only — ไม่ต้องรับ tx) · ไม่มี cache
export const packTypePublicService = () => {
    const logger = new WinstonLogger();
    const repository = new PackTypePrismaRepository(prisma);
    return new PackTypePublicService(new PackTypeHasActiveCheckUseCase(new PackTypeHasActiveCheckOrchestrator(repository), logger));
};
