import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductAttributeMoveCommand as ProductAttributeMoveDto} from "@/server/catalog/applications/dto/product.dto";
import {ProductAttributeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {moveItem} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B2 — กติกา 4 ลำดับไส้ต่อแป้ง: สลับกับไส้ข้างๆ ของแป้งเดียวกัน
export type ProductAttributeMoveCommand = ProductAttributeMoveDto;

export class ProductAttributeMoveOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductAttributeMoveCommand): Promise<{ id: string; changed: number }> {
        const current = await this.repository.findAttributeById(command.id, command.workSpaceId);
        if (!current) throw new ProductAttributeNotFoundError();
        const siblings = await this.repository.listAttributes(current.productId, command.workSpaceId);
        const changes = moveItem(
            siblings.map((attribute) => ({id: attribute.id as string, sortOrder: attribute.sortOrder, createdAt: attribute.createdAt})),
            command.id,
            command.direction,
        );
        if (changes === null) throw new ProductAttributeNotFoundError();
        if (changes.length > 0) await this.repository.reorderAttributes(command.workSpaceId, changes);
        return {id: command.id, changed: changes.length};
    }
}
