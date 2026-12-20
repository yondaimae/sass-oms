import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PresetPrismaRepository} from "@/server/catalog/infrastructure/prisma/preset.prisma.repository";
import {PackTypePrismaRepository} from "@/server/catalog/infrastructure/prisma/packType.prisma.repository";
import {ProductPrismaRepository} from "@/server/catalog/infrastructure/prisma/product.prisma.repository";
import {
    CatalogOrderOptionsReadOrchestrator
} from "@/server/catalog/applications/catalog-order-options-read/catalogOrderOptionsRead.orchestrator";
import {
    CatalogOrderOptionsReadUseCase
} from "@/server/catalog/applications/catalog-order-options-read/catalogOrderOptionsRead.usecase";
import {PresetPublicService} from "@/server/catalog/infrastructure/services/presetPublic.service";

// B4 — composition root ของ PresetPublicService (read-only — ไม่ต้องรับ tx) · ไม่มี cache
export const presetPublicService = () => {
    const logger = new WinstonLogger();
    const orchestrator = new CatalogOrderOptionsReadOrchestrator(
        new PresetPrismaRepository(prisma),
        new PackTypePrismaRepository(prisma),
        new ProductPrismaRepository(prisma),
    );
    return new PresetPublicService(new CatalogOrderOptionsReadUseCase(orchestrator, logger));
};
