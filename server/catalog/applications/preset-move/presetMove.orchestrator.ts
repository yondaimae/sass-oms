import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {PresetMoveCommand as PresetMoveDto} from "@/server/catalog/applications/dto/preset.dto";
import {PresetNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {moveItem} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B3 — ปุ่มขึ้น/ลง: สลับกับสูตรข้างๆ ในร้านเดียวกัน (เหมือน B2)
export type PresetMoveCommand = PresetMoveDto;

export class PresetMoveOrchestrator {
    constructor(private readonly repository: IPresetRepository) {
    }

    async execute(command: PresetMoveCommand): Promise<{ id: string; changed: number }> {
        const presets = await this.repository.list(command.workSpaceId);
        const changes = moveItem(
            presets.map((row) => ({id: row.id as string, sortOrder: row.sortOrder, createdAt: row.createdAt})),
            command.id,
            command.direction,
        );
        if (changes === null) throw new PresetNotFoundError();
        if (changes.length > 0) await this.repository.reorder(command.workSpaceId, changes);
        return {id: command.id, changed: changes.length};
    }
}
