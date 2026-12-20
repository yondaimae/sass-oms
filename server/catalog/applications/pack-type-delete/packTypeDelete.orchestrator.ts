import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {CatalogDeleteCommand} from "@/server/catalog/applications/dto/product.dto";
import {PackTypeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B3 — ลบแพ็ก = soft delete · ⭐ กติกา 4: ไม่บล็อกแม้สูตรใช้อยู่ (สูตรขึ้น "ต้องแก้") · ของร้านอื่น/ถูกลบแล้ว = ไม่พบ
export type PackTypeDeleteCommand = CatalogDeleteCommand;

export class PackTypeDeleteOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(command: PackTypeDeleteCommand): Promise<{ id: string }> {
        if (!await this.repository.softDelete(command.id, command.workSpaceId)) throw new PackTypeNotFoundError();
        return {id: command.id};
    }
}
