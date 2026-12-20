import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductAttributeUpdateCommand as ProductAttributeUpdateDto} from "@/server/catalog/applications/dto/product.dto";
import {ProductAttributeEntity} from "@/server/catalog/domain/entities/productAttribute.entity";
import {ProductAttributeNameExistError, ProductAttributeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B2 — แก้ชื่อ/เปิด-ปิดไส้ · ชื่อใหม่ห้ามซ้ำไส้อื่นในกลุ่มเดียวกันของแป้งเดียวกัน · ของร้านอื่น/ถูกลบ = ไม่พบ
export type ProductAttributeUpdateCommand = ProductAttributeUpdateDto;

export class ProductAttributeUpdateOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductAttributeUpdateCommand): Promise<ProductAttributeEntity> {
        const {id, workSpaceId, name, isActive} = command;
        const current = await this.repository.findAttributeById(id, workSpaceId);
        if (!current) throw new ProductAttributeNotFoundError();
        if (name !== undefined && await this.repository.existsAttributeByName(current.productId, workSpaceId, current.groupName, name, id)) {
            throw new ProductAttributeNameExistError();
        }
        const data = {...(name !== undefined ? {name} : {}), ...(isActive !== undefined ? {isActive} : {})};
        const updated = await this.repository.updateAttribute(id, workSpaceId, data);
        if (!updated) throw new ProductAttributeNotFoundError();
        return updated;
    }
}
