import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductUpdateCommand as ProductUpdateDto} from "@/server/catalog/applications/dto/product.dto";
import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";
import {ProductNameExistError, ProductNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B2 — แก้ชื่อ/ราคา/เปิด-ปิด · ชื่อใหม่ห้ามซ้ำแป้งอื่นในร้าน · ของร้านอื่น/ถูกลบ = ไม่พบ
export type ProductUpdateCommand = ProductUpdateDto;

export class ProductUpdateOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductUpdateCommand): Promise<ProductEntity> {
        const {id, workSpaceId, name, price, isActive} = command;
        if (name !== undefined && await this.repository.existsByName(workSpaceId, name, id)) {
            throw new ProductNameExistError();
        }
        const data = {
            ...(name !== undefined ? {name} : {}),
            ...(price !== undefined ? {price} : {}),
            ...(isActive !== undefined ? {isActive} : {}),
        };
        const updated = await this.repository.update(id, workSpaceId, data);
        if (!updated) throw new ProductNotFoundError();
        return updated;
    }
}
