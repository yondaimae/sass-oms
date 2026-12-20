import {IPresetRepository} from "@/server/catalog/domain/repositories/preset.repository";
import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {toPresetResponses} from "@/server/catalog/applications/preset-list/presetList.orchestrator";

// B4 — ตัวเลือกของหน้ากรอกออเดอร์ (ส่งต่อ B4 ใน docs/crumb/B3-RESULT.md) — order อ่านผ่าน PresetPublicService.listOrderOptions เท่านั้น
// 3 query ต่อครั้ง (สูตร · แพ็ก · แป้งพร้อมไส้) · "สูตรใช้ได้" คำนวณสดทุกครั้งด้วย toPresetResponses() ตัวเดียวกับหน้าสูตร · ไม่ cache
// เฉพาะของที่เปิดอยู่: แป้ง (พร้อมไส้ที่เปิดอยู่) · แพ็ก · สูตรที่เปิดอยู่และใช้ได้ — ไม่อยู่ในรายการ = order ถือว่าใช้ไม่ได้
export type CatalogOrderOptionsReadCommand = { workSpaceId: string };

export interface ICatalogOrderOptions {
    products: { id: string; name: string; isActive: boolean; attributes: { id: string; name: string; isActive: boolean }[] }[];
    packTypes: { id: string; name: string; ballCount: number; isActive: boolean }[];
    presets: {
        id: string;
        name: string;
        packTypeId: string;
        packTypeName: string;
        packSize: number | null;
        items: { productId: string; productAttributeId: string | null; productName: string; attributeName: string | null; ballCount: number }[];
    }[];
}

export class CatalogOrderOptionsReadOrchestrator {
    constructor(
        private readonly presetRepository: IPresetRepository,
        private readonly packTypeRepository: IPackTypeRepository,
        private readonly productRepository: IProductRepository,
    ) {
    }

    async execute(command: CatalogOrderOptionsReadCommand): Promise<ICatalogOrderOptions> {
        const {workSpaceId} = command;
        const [presets, packTypes, products] = await Promise.all([
            this.presetRepository.list(workSpaceId),
            this.packTypeRepository.list(workSpaceId),
            this.productRepository.list(workSpaceId),
        ]);
        return {
            products: products.filter((product) => product.isActive).map((product) => ({
                id: product.id as string,
                name: product.name,
                isActive: true,
                attributes: product.attributes.filter((attribute) => attribute.isActive)
                    .map((attribute) => ({id: attribute.id as string, name: attribute.name, isActive: true})),
            })),
            packTypes: packTypes.filter((packType) => packType.isActive)
                .map((packType) => ({id: packType.id as string, name: packType.name, ballCount: packType.ballCount, isActive: true})),
            presets: toPresetResponses(presets, packTypes, products)
                .filter((preset) => preset.isActive && preset.isUsable)
                .map(({id, name, packTypeId, packTypeName, packSize, items}) => ({id, name, packTypeId, packTypeName, packSize, items})),
        };
    }
}
