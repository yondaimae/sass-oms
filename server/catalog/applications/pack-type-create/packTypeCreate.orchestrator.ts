import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {PackTypeCreateCommand as PackTypeCreateDto} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";
import {PackTypeNameExistError} from "@/server/catalog/domain/errors/catalog.error";
import {nextSortOrder} from "@/server/catalog/domain/services/catalogSortOrder.service";

// B3 — กติกา 1: ชื่อแพ็กห้ามซ้ำในร้าน (ไม่สนตัวพิมพ์ · ที่ถูกลบไม่นับ) · แพ็กใหม่เปิดอยู่และต่อท้ายลำดับ
export type PackTypeCreateCommand = PackTypeCreateDto;

export class PackTypeCreateOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(command: PackTypeCreateCommand): Promise<PackTypeEntity> {
        const {workSpaceId, name, ballCount, price} = command;
        if (await this.repository.existsByName(workSpaceId, name, undefined)) throw new PackTypeNameExistError();
        const max = await this.repository.maxSortOrder(workSpaceId);
        return this.repository.create(PackTypeEntity.create({
            workSpaceId,
            name,
            ballCount,
            price: price ?? null,
            isActive: true,
            sortOrder: nextSortOrder(max),
        }));
    }
}
