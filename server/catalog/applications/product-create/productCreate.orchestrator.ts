import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductCreateCommand as ProductCreateDto} from "@/server/catalog/applications/dto/product.dto";
import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";
import {ProductNameExistError} from "@/server/catalog/domain/errors/catalog.error";
import {nextSortOrder} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B2 — กติกา 1 ชื่อแป้งห้ามซ้ำในร้าน (ไม่สนตัวพิมพ์ · แป้งที่ถูกลบไม่นับ) · กติกา 4 ของใหม่ต่อท้าย
export type ProductCreateCommand = ProductCreateDto;

export class ProductCreateOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductCreateCommand): Promise<ProductEntity> {
        if (await this.repository.existsByName(command.workSpaceId, command.name, undefined)) {
            throw new ProductNameExistError();
        }
        const max = await this.repository.maxSortOrder(command.workSpaceId);
        return this.repository.create(ProductEntity.create({
            workSpaceId: command.workSpaceId,
            name: command.name,
            price: command.price ?? null,
            isActive: true,
            sortOrder: nextSortOrder(max),
        }));
    }
}
