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

import {PackTypeListOrchestrator} from "@/server/catalog/applications/pack-type-list/packTypeList.orchestrator";
import {PackTypeListUseCase} from "@/server/catalog/applications/pack-type-list/packTypeList.usecase";
import {PackTypeCreateOrchestrator} from "@/server/catalog/applications/pack-type-create/packTypeCreate.orchestrator";
import {PackTypeCreateUseCase} from "@/server/catalog/applications/pack-type-create/packTypeCreate.usecase";
import {PackTypeUpdateOrchestrator} from "@/server/catalog/applications/pack-type-update/packTypeUpdate.orchestrator";
import {PackTypeUpdateUseCase} from "@/server/catalog/applications/pack-type-update/packTypeUpdate.usecase";
import {PackTypeMoveOrchestrator} from "@/server/catalog/applications/pack-type-move/packTypeMove.orchestrator";
import {PackTypeMoveUseCase} from "@/server/catalog/applications/pack-type-move/packTypeMove.usecase";
import {PackTypeDeleteOrchestrator} from "@/server/catalog/applications/pack-type-delete/packTypeDelete.orchestrator";
import {PackTypeDeleteUseCase} from "@/server/catalog/applications/pack-type-delete/packTypeDelete.usecase";
import {PresetListOrchestrator} from "@/server/catalog/applications/preset-list/presetList.orchestrator";
import {PresetListUseCase} from "@/server/catalog/applications/preset-list/presetList.usecase";
import {PresetCreateOrchestrator} from "@/server/catalog/applications/preset-create/presetCreate.orchestrator";
import {PresetCreateUseCase} from "@/server/catalog/applications/preset-create/presetCreate.usecase";
import {PresetUpdateOrchestrator} from "@/server/catalog/applications/preset-update/presetUpdate.orchestrator";
import {PresetUpdateUseCase} from "@/server/catalog/applications/preset-update/presetUpdate.usecase";
import {PresetMoveOrchestrator} from "@/server/catalog/applications/preset-move/presetMove.orchestrator";
import {PresetMoveUseCase} from "@/server/catalog/applications/preset-move/presetMove.usecase";
import {PresetDeleteOrchestrator} from "@/server/catalog/applications/preset-delete/presetDelete.orchestrator";
import {PresetDeleteUseCase} from "@/server/catalog/applications/preset-delete/presetDelete.usecase";
import {PackTypePrismaRepository} from "@/server/catalog/infrastructure/prisma/packType.prisma.repository";
import {PresetPrismaRepository} from "@/server/catalog/infrastructure/prisma/preset.prisma.repository";

// B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) · B3 — แพ็ก + สูตร — ไม่มี cache (หน้าตั้งค่าอ่านสดทุกครั้ง)
export const catalogContainer = () => {
    const logger = new WinstonLogger();
    const repository = new ProductPrismaRepository(prisma);
    const packTypeRepository = new PackTypePrismaRepository(prisma);
    const presetRepository = new PresetPrismaRepository(prisma);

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
        // B3 — แพ็ก
        packTypeListUseCase: new PackTypeListUseCase(new PackTypeListOrchestrator(packTypeRepository), logger),
        packTypeCreateUseCase: new PackTypeCreateUseCase(new PackTypeCreateOrchestrator(packTypeRepository), logger),
        packTypeUpdateUseCase: new PackTypeUpdateUseCase(new PackTypeUpdateOrchestrator(packTypeRepository), logger),
        packTypeMoveUseCase: new PackTypeMoveUseCase(new PackTypeMoveOrchestrator(packTypeRepository), logger),
        packTypeDeleteUseCase: new PackTypeDeleteUseCase(new PackTypeDeleteOrchestrator(packTypeRepository), logger),
        // B3 — สูตร (ตรวจ/คำนวณ "ใช้ได้หรือไม่" จากแพ็ก + แป้ง/ไส้ของร้าน — repository ใน domain เดียวกัน)
        presetListUseCase: new PresetListUseCase(new PresetListOrchestrator(presetRepository, packTypeRepository, repository), logger),
        presetCreateUseCase: new PresetCreateUseCase(new PresetCreateOrchestrator(presetRepository, packTypeRepository, repository), logger),
        presetUpdateUseCase: new PresetUpdateUseCase(new PresetUpdateOrchestrator(presetRepository, packTypeRepository, repository), logger),
        presetMoveUseCase: new PresetMoveUseCase(new PresetMoveOrchestrator(presetRepository), logger),
        presetDeleteUseCase: new PresetDeleteUseCase(new PresetDeleteOrchestrator(presetRepository), logger),
    };
};
