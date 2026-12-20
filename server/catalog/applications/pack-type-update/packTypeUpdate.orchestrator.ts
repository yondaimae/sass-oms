import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {PackTypeUpdateCommand as PackTypeUpdateDto} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";
import {PackTypeNameExistError, PackTypeNotFoundError} from "@/server/catalog/domain/errors/catalog.error";

// B3 — แก้ชื่อ/ขนาด/ราคา/เปิด-ปิด · ⭐ กติกา 4: ไม่บล็อกแม้สูตรใช้อยู่ (สูตรขึ้น "ต้องแก้" ตอนอ่าน) · ของร้านอื่น/ถูกลบ = ไม่พบ
export type PackTypeUpdateCommand = PackTypeUpdateDto;

export class PackTypeUpdateOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(command: PackTypeUpdateCommand): Promise<PackTypeEntity> {
        const {id, workSpaceId, name, ballCount, price, isActive} = command;
        if (name !== undefined && await this.repository.existsByName(workSpaceId, name, id)) throw new PackTypeNameExistError();
        const updated = await this.repository.update(id, workSpaceId, {
            ...(name !== undefined ? {name} : {}),
            ...(ballCount !== undefined ? {ballCount} : {}),
            ...(price !== undefined ? {price} : {}),
            ...(isActive !== undefined ? {isActive} : {}),
        });
        if (!updated) throw new PackTypeNotFoundError();
        return updated;
    }
}
