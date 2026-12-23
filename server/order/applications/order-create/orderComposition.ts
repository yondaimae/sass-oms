import {DomainError} from "@/server/share/domain/errors/domain.error";
import {OrderCatalogOptions} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {OrderItemInput, OrderPackInput, OrderPresetInput} from "@/server/order/domain/repositories/order.repository";
import {OrderItemProps, OrderPackProps, OrderPresetProps} from "@/server/order/domain/entities/order.entity";
import {
    mergeOrderItems,
    mergeOrderPresets,
    OrderPresetDraft,
    orderItemProblems,
    OrderItemDraft,
    OrderItemProblem,
    OrderPackDraft,
    orderPackProblems,
    orderPairKey,
    positivePacks,
} from "@/server/order/domain/services/orderComposition.service";
import {
    OrderAttributeRequiredError,
    OrderItemUnavailableError,
    OrderPackTypeUnavailableError,
    OrderPresetUnavailableError,
} from "@/server/order/domain/errors/order.error";

// B4 — ประกอบแถวขนม/แพ็กของออเดอร์ (ใช้ร่วมตอนสร้างและตอนแก้) — docs/feature/bakery/B4-order-entry.md กติกา 3–5, 8
// - คู่ซ้ำรวมเป็นแถวเดียว · แพ็ก 0 ตัดทิ้ง/ชนิดซ้ำรวม
// - แถว/แพ็กใหม่ตรวจกับตัวเลือกสดของ catalog · original (ตอนแก้) = แถว/แพ็กที่มีอยู่เดิมคงไว้ได้พร้อมชื่อ ณ ตอนสั่งเดิม
// - B4b: สูตรที่เติม (1 สูตร/ออเดอร์ — ซ้ำรวมจำนวน) · สูตรใหม่ต้องใช้ได้ตอนบันทึก (ชื่อ ณ ตอนสั่งมาจาก catalog) · สูตรที่อยู่ในออเดอร์เดิมคงไว้ได้
//   (ชื่อเดิม) · แถวขนมที่มี presetId ต้องอ้างสูตรที่อยู่ในรายการสูตรของออเดอร์นี้ (กัน presetId ของร้านอื่นหรือสูตรลอย)
export interface OriginalOrderLines {
    items: OrderItemProps[];
    packs: OrderPackProps[];
    presets: OrderPresetProps[];
}

const itemProblemError = (problem: OrderItemProblem): DomainError =>
    problem.code === 'ATTRIBUTE_REQUIRED' ? new OrderAttributeRequiredError() : new OrderItemUnavailableError();

export function composeOrderLines(
    items: OrderItemDraft[],
    packs: OrderPackDraft[],
    catalog: OrderCatalogOptions,
    original: OriginalOrderLines = {items: [], packs: [], presets: []},
    presets: OrderPresetDraft[] = [],
): { items: OrderItemInput[]; packs: OrderPackInput[]; presets: OrderPresetInput[] } {
    const mergedItems = mergeOrderItems(items);
    const keptPairs = new Map(original.items.map((item) => [orderPairKey(item.productId, item.productAttributeId), item]));
    const keptPacks = new Map(original.packs.map((pack) => [pack.packTypeId, pack]));

    const itemProblem = orderItemProblems(mergedItems, catalog.products, new Set(keptPairs.keys()))[0];
    if (itemProblem) throw itemProblemError(itemProblem);

    const keptPresets = new Map(original.presets.map((preset) => [preset.presetId, preset]));
    const presetById = new Map(catalog.presets.map((preset) => [preset.id, preset]));
    const composedPresets = mergeOrderPresets(presets).map((preset, index): OrderPresetInput => {
        const kept = keptPresets.get(preset.presetId);
        const name = kept?.presetName ?? presetById.get(preset.presetId)?.name;
        if (name === undefined) throw new OrderPresetUnavailableError();
        return {presetId: preset.presetId, presetName: name, quantity: preset.quantity, sortOrder: index};
    });
    const presetIds = new Set(composedPresets.map((preset) => preset.presetId));
    if (mergedItems.some((item) => item.presetId !== null && !presetIds.has(item.presetId))) throw new OrderPresetUnavailableError();

    const productById = new Map(catalog.products.map((product) => [product.id, product]));
    const composedItems = mergedItems.map((item, index): OrderItemInput => {
        const kept = keptPairs.get(orderPairKey(item.productId, item.productAttributeId));
        if (kept) {
            return {...item, productName: kept.productName, attributeName: kept.attributeName, sortOrder: index};
        }
        const product = productById.get(item.productId)!;
        const attribute = item.productAttributeId === null ? null : product.attributes.find((row) => row.id === item.productAttributeId)!;
        return {...item, productName: product.name, attributeName: attribute?.name ?? null, sortOrder: index};
    });

    const mergedPacks = positivePacks(packs);
    if (orderPackProblems(mergedPacks, catalog.packTypes, new Set(keptPacks.keys())).length > 0) throw new OrderPackTypeUnavailableError();
    const packById = new Map(catalog.packTypes.map((packType) => [packType.id, packType]));
    const composedPacks = mergedPacks.map((pack, index): OrderPackInput => {
        const kept = keptPacks.get(pack.packTypeId);
        if (kept) return {packTypeId: pack.packTypeId, packTypeName: kept.packTypeName, packBallCount: kept.packBallCount, quantity: pack.quantity, sortOrder: index};
        const packType = packById.get(pack.packTypeId)!;
        return {packTypeId: pack.packTypeId, packTypeName: packType.name, packBallCount: packType.ballCount, quantity: pack.quantity, sortOrder: index};
    });
    return {items: composedItems, packs: composedPacks, presets: composedPresets};
}
