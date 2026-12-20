import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {IResponsePreset, IResponsePresetPage} from "@/server/catalog/applications/dto/preset.dto";
import {PresetEntity} from "@/server/catalog/domain/entities/preset.entity";
import {PackTypeEntity} from "@/server/catalog/domain/entities/packType.entity";
import {ProductEntity} from "@/server/catalog/domain/entities/product.entity";
import {CatalogProductState, presetBallTotal, presetProblems} from "@/server/catalog/domain/services/presetValidity.service";
import {toPackTypeResponse} from "@/server/catalog/applications/pack-type-list/packTypeList.orchestrator";
import {toProductResponse} from "@/server/catalog/applications/product-list/productList.orchestrator";

// B3 — หน้า /settings/presets: สูตรของร้าน + ⭐ "ใช้ได้หรือไม่" คำนวณตอนอ่าน (กติกา 4) + ตัวเลือกของตัวแก้สูตร
// อ่าน 3 query (สูตร · แพ็ก · แป้งพร้อมไส้) ต่อหน้า ไม่ใช่ต่อสูตร · B4 ใช้ toPresetResponses() ตัวเดียวกันแล้วกรอง isActive && isUsable
export type PresetListCommand = { workSpaceId: string };

const toProductState = (product: ProductEntity): CatalogProductState => ({
    id: product.id as string,
    isActive: product.isActive,
    attributes: product.attributes.map((attribute) => ({id: attribute.id as string, isActive: attribute.isActive})),
});

export function toPresetResponses(presets: PresetEntity[], packTypes: PackTypeEntity[], products: ProductEntity[]): IResponsePreset[] {
    const packById = new Map(packTypes.map((packType) => [packType.id as string, packType]));
    const productStates = products.map(toProductState);
    return presets.map((preset) => {
        const pack = packById.get(preset.packTypeId) ?? null; // ไม่อยู่ใน list = ถูกลบ
        const items = preset.items;
        const problems = presetProblems(items, pack ? {ballCount: pack.ballCount, isActive: pack.isActive} : null, productStates);
        return {
            id: preset.id as string,
            name: preset.name,
            packTypeId: preset.packTypeId,
            packTypeName: pack?.name ?? preset.packTypeName ?? '',
            packSize: pack?.ballCount ?? null,
            totalBalls: presetBallTotal(items),
            isActive: preset.isActive,
            sortOrder: preset.sortOrder,
            items: items.map((item) => ({
                productId: item.productId,
                productName: item.productName ?? '',
                productAttributeId: item.productAttributeId,
                attributeName: item.attributeName ?? null,
                ballCount: item.ballCount,
            })),
            problems,
            isUsable: problems.length === 0,
        };
    });
}

export class PresetListOrchestrator {
    constructor(
        private readonly presetRepository: IPresetRepository,
        private readonly packTypeRepository: IPackTypeRepository,
        private readonly productRepository: IProductRepository,
    ) {
    }

    async execute(command: PresetListCommand): Promise<IResponsePresetPage> {
        const {workSpaceId} = command;
        const [presets, packTypes, products] = await Promise.all([
            this.presetRepository.list(workSpaceId),
            this.packTypeRepository.list(workSpaceId),
            this.productRepository.list(workSpaceId),
        ]);
        return {
            presets: toPresetResponses(presets, packTypes, products),
            // ตัวเลือก: เฉพาะที่เปิดอยู่ (list ไม่คืนที่ถูกลบอยู่แล้ว)
            packTypes: packTypes.filter((packType) => packType.isActive).map(toPackTypeResponse),
            products: products.filter((product) => product.isActive).map(toProductResponse)
                .map((product) => ({...product, attributes: product.attributes.filter((attribute) => attribute.isActive)})),
        };
    }
}
