// B4 — กติกาแถวขนม/แพ็ก/สูตรของออเดอร์ — docs/feature/bakery/B4-order-entry.md กติกา 3–8 · pure function ไม่ผูก DB
// ใช้ทั้งฝั่ง server (ตรวจตอนบันทึก) และหน้าจอ (เติมจากสูตร · ยอดสด) — ห้าม import อะไรจาก domain อื่น

export interface OrderItemDraft {
    productId: string;
    productAttributeId: string | null; // null = แป้งที่ไม่มีไส้
    ballCount: number;
    presetId: string | null; // มาจากสูตรไหน (ข้อมูลประกอบ) · ว่างได้
}

// B4b — สูตรที่เติม (1 สูตร/ออเดอร์) — ชนิดซ้ำรวมจำนวนแพ็ก
export interface OrderPresetDraft {
    presetId: string;
    quantity: number;
}

export interface OrderPackDraft {
    packTypeId: string;
    quantity: number;
}

// แป้ง/แพ็กของร้านตามที่ catalog ส่งมา — ไม่อยู่ในรายการ = ปิด/ลบ/ของร้านอื่น (ใช้ไม่ได้)
export interface OrderCatalogProductState {
    id: string;
    name: string;
    isActive: boolean;
    attributes: { id: string; name: string; isActive: boolean }[];
}

export interface OrderCatalogPackState {
    id: string;
    name: string;
    ballCount: number;
    isActive: boolean;
}

export interface OrderPresetSource {
    id: string;
    packTypeId: string;
    items: { productId: string; productAttributeId: string | null; ballCount: number }[];
}

export type OrderItemProblem =
    | { code: 'PRODUCT_UNAVAILABLE'; productId: string }
    | { code: 'ATTRIBUTE_UNAVAILABLE'; productId: string; productAttributeId: string }
    | { code: 'ATTRIBUTE_REQUIRED'; productId: string };

export type OrderPackProblem = { code: 'PACK_TYPE_UNAVAILABLE'; packTypeId: string };

export const orderPairKey = (productId: string, productAttributeId: string | null) => `${productId}:${productAttributeId ?? ''}`;

// กติกา 3 (B4b) — คู่ (แป้ง, ไส้) ซ้ำ **ในที่มาเดียวกัน** (สูตรเดียวกัน หรือสั่งเดี่ยวด้วยกัน) = รวมเป็นแถวเดียว (รวมจำนวน · ลำดับของแถวแรก)
// แถวจากสูตรไม่รวมกับแถวสั่งเดี่ยว/แถวของสูตรอื่น — ที่มาของแถวต้องยังบอกได้ตอนแพ็ก
export function mergeOrderItems(items: OrderItemDraft[]): OrderItemDraft[] {
    const merged = new Map<string, OrderItemDraft>();
    for (const item of items) {
        const key = `${item.presetId ?? ''}|${orderPairKey(item.productId, item.productAttributeId)}`;
        const existing = merged.get(key);
        if (existing) existing.ballCount += item.ballCount;
        else merged.set(key, {...item});
    }
    return [...merged.values()];
}

export function mergeOrderPresets(presets: OrderPresetDraft[]): OrderPresetDraft[] {
    const merged = new Map<string, OrderPresetDraft>();
    for (const preset of presets) {
        if (preset.quantity <= 0) continue;
        const existing = merged.get(preset.presetId);
        if (existing) existing.quantity += preset.quantity;
        else merged.set(preset.presetId, {...preset});
    }
    return [...merged.values()];
}

// กติกา 5 — เก็บเฉพาะแพ็กที่จำนวน > 0 · ชนิดซ้ำรวมจำนวน
export function positivePacks(packs: OrderPackDraft[]): OrderPackDraft[] {
    const merged = new Map<string, OrderPackDraft>();
    for (const pack of packs) {
        if (pack.quantity <= 0) continue;
        const existing = merged.get(pack.packTypeId);
        if (existing) existing.quantity += pack.quantity;
        else merged.set(pack.packTypeId, {...pack});
    }
    return [...merged.values()];
}

// กติกา 3 + 8 — แถวใหม่ต้องเป็นแป้ง/ไส้ที่เปิดอยู่ · แป้งที่มีไส้ (ที่เลือกได้) ต้องเลือกไส้ · ไส้ต้องเป็นของแป้งนั้น
// kept = คู่ที่อยู่ในออเดอร์เดิม (ตอนแก้) — คงไว้ได้แม้แป้ง/ไส้ถูกปิด/ลบไปแล้ว (ไม่ตรวจกับ catalog)
export function orderItemProblems(
    items: OrderItemDraft[],
    products: OrderCatalogProductState[],
    kept: ReadonlySet<string> = new Set(),
): OrderItemProblem[] {
    const productById = new Map(products.map((product) => [product.id, product]));
    const problems: OrderItemProblem[] = [];
    for (const item of items) {
        if (kept.has(orderPairKey(item.productId, item.productAttributeId))) continue;
        const product = productById.get(item.productId);
        if (!product || !product.isActive) {
            problems.push({code: 'PRODUCT_UNAVAILABLE', productId: item.productId});
            continue;
        }
        const activeAttributeIds = new Set(product.attributes.filter((attribute) => attribute.isActive).map((attribute) => attribute.id));
        if (item.productAttributeId === null) {
            if (activeAttributeIds.size > 0) problems.push({code: 'ATTRIBUTE_REQUIRED', productId: item.productId});
        } else if (!activeAttributeIds.has(item.productAttributeId)) {
            problems.push({code: 'ATTRIBUTE_UNAVAILABLE', productId: item.productId, productAttributeId: item.productAttributeId});
        }
    }
    return problems;
}

// กติกา 5 + 8 — แพ็กใหม่ต้องเปิดอยู่ · แพ็กที่อยู่ในออเดอร์เดิมคงไว้ได้
export function orderPackProblems(
    packs: OrderPackDraft[],
    packTypes: OrderCatalogPackState[],
    kept: ReadonlySet<string> = new Set(),
): OrderPackProblem[] {
    const packById = new Map(packTypes.map((packType) => [packType.id, packType]));
    return packs
        .filter((pack) => !kept.has(pack.packTypeId) && !packById.get(pack.packTypeId)?.isActive)
        .map((pack) => ({code: 'PACK_TYPE_UNAVAILABLE', packTypeId: pack.packTypeId}));
}

// กติกา 4 — เลือกสูตร × จำนวนแพ็ก → แถวขนม (ลูกในสูตร × จำนวน) + แพ็ก (× จำนวน) · หลายสูตรได้ · คู่ซ้ำ/แพ็กซ้ำรวมกัน
export function applyPresets(selections: { preset: OrderPresetSource; quantity: number }[]): { items: OrderItemDraft[]; packs: OrderPackDraft[] } {
    const items: OrderItemDraft[] = [];
    const packs: OrderPackDraft[] = [];
    for (const {preset, quantity} of selections) {
        if (!Number.isInteger(quantity) || quantity <= 0) continue;
        for (const item of preset.items) {
            items.push({productId: item.productId, productAttributeId: item.productAttributeId, ballCount: item.ballCount * quantity, presetId: preset.id});
        }
        packs.push({packTypeId: preset.packTypeId, quantity});
    }
    return {items: mergeOrderItems(items), packs: positivePacks(packs)};
}

export const orderBallTotal = (items: { ballCount: number }[]) => items.reduce((sum, item) => sum + item.ballCount, 0);

// กติกา 6 — ความจุแพ็กเป็นข้อมูลแสดงเท่านั้น (ไม่บล็อก)
export const orderPackCapacity = (packs: { packBallCount: number; quantity: number }[]) =>
    packs.reduce((sum, pack) => sum + pack.packBallCount * pack.quantity, 0);

// กติกา 7 — ยอดรวม = ค่าขนม + ค่าส่ง (คิดเป็นสตางค์ กันเศษทศนิยมลอย)
export const orderTotalAmount = (itemsAmount: number, shippingAmount: number) =>
    (Math.round(itemsAmount * 100) + Math.round(shippingAmount * 100)) / 100;
