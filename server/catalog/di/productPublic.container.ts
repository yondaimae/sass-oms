import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {ProductPrismaRepository} from "@/server/catalog/infrastructure/prisma/product.prisma.repository";
import {
    ProductHasActiveCheckOrchestrator
} from "@/server/catalog/applications/product-has-active-check/productHasActiveCheck.orchestrator";
import {
    ProductHasActiveCheckUseCase
} from "@/server/catalog/applications/product-has-active-check/productHasActiveCheck.usecase";
import {ProductPublicService} from "@/server/catalog/infrastructure/services/productPublic.service";

// B2 — composition root ของ ProductPublicService (read-only — ไม่ต้องรับ tx) · ไม่มี cache
export const productPublicService = () => {
    const logger = new WinstonLogger();
    const repository = new ProductPrismaRepository(prisma);
    return new ProductPublicService(new ProductHasActiveCheckUseCase(new ProductHasActiveCheckOrchestrator(repository), logger));
};
