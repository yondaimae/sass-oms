import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {ProductPrismaRepository} from "@/server/catalog/infrastructure/prisma/product.prisma.repository";
import {ProductListOrchestrator} from "@/server/catalog/applications/product-list/productList.orchestrator";
import {ProductListUseCase} from "@/server/catalog/applications/product-list/productList.usecase";
import {ProductCreateOrchestrator} from "@/server/catalog/applications/product-create/productCreate.orchestrator";
import {ProductCreateUseCase} from "@/server/catalog/applications/product-create/productCreate.usecase";
import {ProductUpdateOrchestrator} from "@/server/catalog/applications/product-update/productUpdate.orchestrator";
import {ProductUpdateUseCase} from "@/server/catalog/applications/product-update/productUpdate.usecase";
import {ProductMoveOrchestrator} from "@/server/catalog/applications/product-move/productMove.orchestrator";
import {ProductMoveUseCase} from "@/server/catalog/applications/product-move/productMove.usecase";
import {ProductDeleteOrchestrator} from "@/server/catalog/applications/product-delete/productDelete.orchestrator";
import {ProductDeleteUseCase} from "@/server/catalog/applications/product-delete/productDelete.usecase";
import {
    ProductAttributeCreateOrchestrator
} from "@/server/catalog/applications/product-attribute-create/productAttributeCreate.orchestrator";
import {
    ProductAttributeCreateUseCase
} from "@/server/catalog/applications/product-attribute-create/productAttributeCreate.usecase";
import {
    ProductAttributeUpdateOrchestrator
} from "@/server/catalog/applications/product-attribute-update/productAttributeUpdate.orchestrator";
import {
    ProductAttributeUpdateUseCase
} from "@/server/catalog/applications/product-attribute-update/productAttributeUpdate.usecase";
import {
    ProductAttributeMoveOrchestrator
} from "@/server/catalog/applications/product-attribute-move/productAttributeMove.orchestrator";
import {
    ProductAttributeMoveUseCase
} from "@/server/catalog/applications/product-attribute-move/productAttributeMove.usecase";
import {
    ProductAttributeDeleteOrchestrator
} from "@/server/catalog/applications/product-attribute-delete/productAttributeDelete.orchestrator";
import {
    ProductAttributeDeleteUseCase
} from "@/server/catalog/applications/product-attribute-delete/productAttributeDelete.usecase";

// B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) — ไม่มี cache (หน้าตั้งค่าอ่านสดทุกครั้ง)
export const catalogContainer = () => {
    const logger = new WinstonLogger();
    const repository = new ProductPrismaRepository(prisma);

    return {
        productListUseCase: new ProductListUseCase(new ProductListOrchestrator(repository), logger),
        productCreateUseCase: new ProductCreateUseCase(new ProductCreateOrchestrator(repository), logger),
        productUpdateUseCase: new ProductUpdateUseCase(new ProductUpdateOrchestrator(repository), logger),
        productMoveUseCase: new ProductMoveUseCase(new ProductMoveOrchestrator(repository), logger),
        productDeleteUseCase: new ProductDeleteUseCase(new ProductDeleteOrchestrator(repository), logger),
        productAttributeCreateUseCase: new ProductAttributeCreateUseCase(new ProductAttributeCreateOrchestrator(repository), logger),
        productAttributeUpdateUseCase: new ProductAttributeUpdateUseCase(new ProductAttributeUpdateOrchestrator(repository), logger),
        productAttributeMoveUseCase: new ProductAttributeMoveUseCase(new ProductAttributeMoveOrchestrator(repository), logger),
        productAttributeDeleteUseCase: new ProductAttributeDeleteUseCase(new ProductAttributeDeleteOrchestrator(repository), logger),
    };
};
