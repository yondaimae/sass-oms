import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {PresetCreateCommand as PresetCreateDto} from "@/server/catalog/applications/dto/preset.dto";
import {PresetEntity} from "@/server/catalog/domain/entities/preset.entity";
import {PresetNameExistError} from "@/server/catalog/domain/errors/catalog.error";
import {nextSortOrder} from "@/server/catalog/domain/services/catalogSortOrder.service";
import {assertPresetComposable, toPresetItemInputs} from "@/server/catalog/applications/preset-create/presetComposition";

// B3 — สร้างสูตร: ชื่อห้ามซ้ำ (กติกา 1) · ⭐ ยอดเท่าขนาดแพ็ก (กติกา 3) · ไส้ถูกแป้ง/คู่ไม่ซ้ำ (กติกา 5) · แป้ง/ไส้/แพ็กของร้านนี้ที่เปิดอยู่ (กติกา 8)
export type PresetCreateCommand = PresetCreateDto;

export class PresetCreateOrchestrator {
    constructor(
        private readonly presetRepository: IPresetRepository,
        private readonly packTypeRepository: IPackTypeRepository,
        private readonly productRepository: IProductRepository,
    ) {
    }

    async execute(command: PresetCreateCommand): Promise<PresetEntity> {
        const {workSpaceId, name, packTypeId, items} = command;
        if (await this.presetRepository.existsByName(workSpaceId, name, undefined)) throw new PresetNameExistError();
        await assertPresetComposable(this.packTypeRepository, this.productRepository, workSpaceId, packTypeId, items);
        const max = await this.presetRepository.maxSortOrder(workSpaceId);
        return this.presetRepository.create(PresetEntity.create({
            workSpaceId,
            name,
            packTypeId,
            isActive: true,
            sortOrder: nextSortOrder(max),
            items: toPresetItemInputs(items),
        }));
    }
}
