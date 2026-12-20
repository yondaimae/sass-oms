import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {CatalogDeleteCommand} from "@/server/catalog/applications/dto/product.dto";
import {PresetNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B3 — ลบสูตร = soft delete (ชื่อนั้นใช้ใหม่ได้) · ของร้านอื่น/ถูกลบแล้ว = ไม่พบ
export type PresetDeleteCommand = CatalogDeleteCommand;

export class PresetDeleteOrchestrator {
    constructor(private readonly repository: IPresetRepository) {
    }

    async execute(command: PresetDeleteCommand): Promise<{ id: string }> {
        if (!await this.repository.softDelete(command.id, command.workSpaceId)) throw new PresetNotFoundError();
        return {id: command.id};
    }
}
