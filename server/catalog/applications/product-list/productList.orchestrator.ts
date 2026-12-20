import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {IResponseProduct} from "@/server/catalog/applications/dto/product.dto";
import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";

// B2 — รายการแป้ง (ที่ไม่ถูกลบ) ของร้าน พร้อมไส้ (ที่ไม่ถูกลบ) เรียงตามลำดับ — query เดียว
export type ProductListCommand = { workSpaceId: string };

export const toProductResponse = (entity: ProductEntity): IResponseProduct => ({
    id: entity.id as string,
    name: entity.name,
    price: entity.price,
    isActive: entity.isActive,
    sortOrder: entity.sortOrder,
    attributes: entity.attributes.map((attribute) => ({
        id: attribute.id as string,
        productId: attribute.productId,
        groupName: attribute.groupName,
        name: attribute.name,
        isActive: attribute.isActive,
        sortOrder: attribute.sortOrder,
    })),
});

export class ProductListOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductListCommand): Promise<IResponseProduct[]> {
        const products = await this.repository.list(command.workSpaceId);
        return products.map(toProductResponse);
    }
}
