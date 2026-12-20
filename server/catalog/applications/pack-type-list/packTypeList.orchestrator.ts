import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IResponsePackType} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";

// B3 — รายการแพ็ก (ที่ไม่ถูกลบ ทั้งเปิดและปิด) ของร้าน เรียงตามลำดับ
export type PackTypeListCommand = { workSpaceId: string };

export const toPackTypeResponse = (entity: PackTypeEntity): IResponsePackType => ({
    id: entity.id as string,
    name: entity.name,
    ballCount: entity.ballCount,
    price: entity.price,
    isActive: entity.isActive,
    sortOrder: entity.sortOrder,
});

export class PackTypeListOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(command: PackTypeListCommand): Promise<IResponsePackType[]> {
        const packTypes = await this.repository.list(command.workSpaceId);
        return packTypes.map(toPackTypeResponse);
    }
}
