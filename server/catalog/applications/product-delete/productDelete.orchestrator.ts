import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {CatalogDeleteCommand} from "@/server/catalog/applications/dto/product.dto";
import {ProductNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B2 — กติกา 2 ลบ = soft delete และไส้ของแป้งนั้นถูก soft delete ตาม (ออเดอร์ B4 เก็บชื่อ ณ ตอนสั่งไว้เอง)
export type ProductDeleteCommand = CatalogDeleteCommand;

export class ProductDeleteOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(command: ProductDeleteCommand): Promise<{ id: string }> {
        const deleted = await this.repository.softDeleteWithAttributes(command.id, command.workSpaceId);
        if (!deleted) throw new ProductNotFoundError();
        return {id: command.id};
    }
}
