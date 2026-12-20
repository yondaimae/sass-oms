import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductAttributeCreateCommand as ProductAttributeCreateDto} from "@/server/catalog/applications/dto/product.dto";
import {DEFAULT_ATTRIBUTE_GROUP, ProductAttributeEntity} from "@/server/catalog/domain/entities/productAttribute.entity";
import {ProductAttributeNameExistError, ProductNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {nextSortOrder} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B2 — ไส้ของแป้ง: (B3 Rule G — กลุ่มเป็น "ไส้" เสมอ server ใส่เอง ไม่รับจาก client)
// แป้งต้องเป็นของร้านนี้ · ชื่อห้ามซ้ำในกลุ่มเดียวกันของแป้งเดียวกัน (ซ้ำข้ามแป้งได้) · ต่อท้ายลำดับของแป้งนั้น
export type ProductAttributeCreateCommand = ProductAttributeCreateDto;

export class ProductAttributeCreateOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductAttributeCreateCommand): Promise<ProductAttributeEntity> {
        const {workSpaceId, productId, name} = command;
        const groupName = DEFAULT_ATTRIBUTE_GROUP;
        const product = await this.repository.findById(productId, workSpaceId);
        if (!product) throw new ProductNotFoundError();
        if (await this.repository.existsAttributeByName(productId, workSpaceId, groupName, name, undefined)) {
            throw new ProductAttributeNameExistError();
        }
        const max = await this.repository.maxAttributeSortOrder(productId, workSpaceId);
        return this.repository.createAttribute(ProductAttributeEntity.create({
            workSpaceId,
            productId,
            groupName,
            name,
            isActive: true,
            sortOrder: nextSortOrder(max),
        }));
    }
}
