import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {PresetUpdateCommand as PresetUpdateDto} from "@/server/catalog/applications/dto/preset.dto";
import {PresetEntity} from "@/server/catalog/domain/entities/preset.entity";
import {PresetNameExistError, PresetNotFoundError} from "@/server/catalog/domain/errors/catalog.error";
import {assertPresetComposable, toPresetItemInputs} from "@/server/catalog/applications/preset-create/presetComposition";

// B3 — แก้สูตร: แก้เนื้อสูตร (แพ็ก + รายการทั้งชุด) ตรวจเหมือนตอนสร้าง แล้วแทนรายการทั้งชุดในธุรกรรมเดียว (repository)
// เปิด/ปิดหรือแก้ชื่ออย่างเดียว ไม่ตรวจเนื้อสูตร — สูตรที่ "ต้องแก้" ยังเปิด/ปิด/เปลี่ยนชื่อได้ (B4 ไม่ให้เลือกอยู่ดี)
export type PresetUpdateCommand = PresetUpdateDto;

export class PresetUpdateOrchestrator {
    constructor(
        private readonly presetRepository: IPresetRepository,
        private readonly packTypeRepository: IPackTypeRepository,
        private readonly productRepository: IProductRepository,
    ) {
    }

    async execute(command: PresetUpdateCommand): Promise<PresetEntity> {
        const {id, workSpaceId, name, packTypeId, items, isActive} = command;
        if (name !== undefined && await this.presetRepository.existsByName(workSpaceId, name, id)) throw new PresetNameExistError();
        const changesContent = packTypeId !== undefined && items !== undefined;
        if (changesContent) {
            // ของร้านอื่น/ถูกลบ = ไม่พบ ก่อนตรวจเนื้อสูตร (ไม่บอกว่าแพ็ก/แป้งของร้านอื่นมีอยู่จริงไหม)
            if (!await this.presetRepository.findById(id, workSpaceId)) throw new PresetNotFoundError();
            await assertPresetComposable(this.packTypeRepository, this.productRepository, workSpaceId, packTypeId, items);
        }
        const updated = await this.presetRepository.update(id, workSpaceId, {
            ...(name !== undefined ? {name} : {}),
            ...(changesContent ? {packTypeId, items: toPresetItemInputs(items)} : {}),
            ...(isActive !== undefined ? {isActive} : {}),
        });
        if (!updated) throw new PresetNotFoundError();
        return updated;
    }
}
