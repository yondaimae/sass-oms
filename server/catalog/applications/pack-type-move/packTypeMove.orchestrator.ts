import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {PackTypeMoveCommand as PackTypeMoveDto} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {moveItem} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B3 — ปุ่มขึ้น/ลง: สลับกับแพ็กข้างๆ ในร้านเดียวกัน (เหมือน B2)
export type PackTypeMoveCommand = PackTypeMoveDto;

export class PackTypeMoveOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(command: PackTypeMoveCommand): Promise<{ id: string; changed: number }> {
        const packTypes = await this.repository.list(command.workSpaceId);
        const changes = moveItem(
            packTypes.map((row) => ({id: row.id as string, sortOrder: row.sortOrder, createdAt: row.createdAt})),
            command.id,
            command.direction,
        );
        if (changes === null) throw new PackTypeNotFoundError();
        if (changes.length > 0) await this.repository.reorder(command.workSpaceId, changes);
        return {id: command.id, changed: changes.length};
    }
}
