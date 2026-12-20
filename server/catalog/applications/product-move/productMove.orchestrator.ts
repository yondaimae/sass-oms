import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {ProductMoveCommand as ProductMoveDto} from "@/server/catalog/applications/dto/product.dto";
import {ProductNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {moveItem} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B2 — กติกา 4 ปุ่มขึ้น/ลง: สลับกับแป้งข้างๆ ในร้านเดียวกัน · บนสุด/ล่างสุด = ไม่มีอะไรเปลี่ยน
export type ProductMoveCommand = ProductMoveDto;

export class ProductMoveOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductMoveCommand): Promise<{ id: string; changed: number }> {
        const products = await this.repository.list(command.workSpaceId);
        const changes = moveItem(
            products.map((product) => ({id: product.id as string, sortOrder: product.sortOrder, createdAt: product.createdAt})),
            command.id,
            command.direction,
        );
        if (changes === null) throw new ProductNotFoundError();
        if (changes.length > 0) await this.repository.reorder(command.workSpaceId, changes);
        return {id: command.id, changed: changes.length};
    }
}
