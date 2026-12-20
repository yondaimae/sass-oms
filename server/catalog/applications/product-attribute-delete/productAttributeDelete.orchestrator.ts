import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {CatalogDeleteCommand} from "@/server/catalog/applications/dto/product.dto";
import {ProductAttributeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B2 — ลบไส้ = soft delete
export type ProductAttributeDeleteCommand = CatalogDeleteCommand;

export class ProductAttributeDeleteOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductAttributeDeleteCommand): Promise<{ id: string }> {
        const deleted = await this.repository.softDeleteAttribute(command.id, command.workSpaceId);
        if (!deleted) throw new ProductAttributeNotFoundError();
        return {id: command.id};
    }
}
