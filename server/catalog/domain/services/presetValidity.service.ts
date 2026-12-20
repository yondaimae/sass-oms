import {DomainError} from "@/server/share/domain/errors/domain.error";
import {
    PresetAttributeRequiredError,
    PresetBallCountMismatchError,
    PresetDuplicateItemError,
    PresetItemUnavailableError,
    PresetPackTypeUnavailableError,
} from "@/server/catalog/domain/errors/catalog.error";

// B3 — "สูตรนี้ใช้ได้ไหม" — docs/feature/bakery/B3-pack-types-presets.md กติกา 3, 4, 5 · pure function ไม่ผูก DB
// ใช้ 2 ทาง: บันทึกสูตร (ปัญหาข้อแรก → error) และอ่านรายการ (ป้าย "ต้องแก้" + เหตุผล — คำนวณตอนอ่าน ไม่เก็บในฐาน)
// นิยาม: สูตรใช้ได้ ⟺ ถ้าบันทึกใหม่ตอนนี้จะผ่าน — ดังนั้นการลบ/ปิดแป้ง ไส้ แพ็ก หรือเปลี่ยนขนาดแพ็ก ทำได้เสมอ แล้วสูตรขึ้น "ต้องแก้" เอง

// แพ็กของสูตร — null = ถูกลบ/ไม่ใช่ของร้านนี้
export interface PresetPackState {
    ballCount: number;
    isActive: boolean;
}

// แป้งที่ไม่ถูกลบของร้าน พร้อมไส้ที่ไม่ถูกลบ — ไส้ที่ค้างใต้แป้งที่ถูกลบไม่มีทางอยู่ในนี้ (ส่งต่อ B2 L1)
export interface CatalogProductState {
    id: string;
    isActive: boolean;
    attributes: { id: string; isActive: boolean }[];
}

export interface PresetItemDraft {
    productId: string;
    productAttributeId: string | null;
    ballCount: number;
}

export type PresetProblem =
    | { code: 'NO_ITEMS' }
    | { code: 'PACK_TYPE_UNAVAILABLE' }
    | { code: 'PRODUCT_UNAVAILABLE'; productId: string }
    | { code: 'ATTRIBUTE_UNAVAILABLE'; productId: string; productAttributeId: string }
    | { code: 'ATTRIBUTE_REQUIRED'; productId: string }
    | { code: 'DUPLICATE_ITEM'; productId: string; productAttributeId: string | null }
    | { code: 'BALL_COUNT_MISMATCH'; total: number; packSize: number };

export const presetBallTotal = (items: { ballCount: number }[]) => items.reduce((sum, item) => sum + item.ballCount, 0);

export function presetProblems(
    items: PresetItemDraft[],
    packType: PresetPackState | null,
    products: CatalogProductState[],
): PresetProblem[] {
    const problems: PresetProblem[] = [];
    if (items.length === 0) problems.push({code: 'NO_ITEMS'});
    if (!packType || !packType.isActive) problems.push({code: 'PACK_TYPE_UNAVAILABLE'});

    const productById = new Map(products.map((product) => [product.id, product]));
    const reportedProducts = new Set<string>();
    const seenPairs = new Set<string>();
    for (const item of items) {
        const pair = `${item.productId}:${item.productAttributeId ?? ''}`;
        if (seenPairs.has(pair)) {
            problems.push({code: 'DUPLICATE_ITEM', productId: item.productId, productAttributeId: item.productAttributeId});
            continue;
        }
        seenPairs.add(pair);

        const product = productById.get(item.productId);
        if (!product || !product.isActive) {
            // แจ้งครั้งเดียวต่อแป้ง (สูตรคละไส้มีหลายแถวของแป้งเดียวกัน)
            if (!reportedProducts.has(item.productId)) problems.push({code: 'PRODUCT_UNAVAILABLE', productId: item.productId});
            reportedProducts.add(item.productId);
            continue;
        }
        const activeAttributeIds = new Set(product.attributes.filter((attribute) => attribute.isActive).map((attribute) => attribute.id));
        if (item.productAttributeId === null) {
            // แป้งที่มีไส้ (ที่เลือกได้) ต้องเลือกไส้ — ไส้ถูกปิดหมด = เลือกไม่ได้ จึงไม่บังคับ
            if (activeAttributeIds.size > 0) problems.push({code: 'ATTRIBUTE_REQUIRED', productId: item.productId});
        } else if (!activeAttributeIds.has(item.productAttributeId)) {
            // ไส้ถูกลบ/ปิด · เป็นไส้ของแป้งอื่น · หรือแป้งนี้ไม่มีไส้
            problems.push({code: 'ATTRIBUTE_UNAVAILABLE', productId: item.productId, productAttributeId: item.productAttributeId});
        }
    }

    // ⭐ กติกา 3 — ยอดรวมต้องเท่าขนาดแพ็กพอดี (แพ็กที่ถูกลบไม่รู้ขนาด — แจ้งแค่แพ็กใช้ไม่ได้)
    const total = presetBallTotal(items);
    if (packType && items.length > 0 && total !== packType.ballCount) {
        problems.push({code: 'BALL_COUNT_MISMATCH', total, packSize: packType.ballCount});
    }
    return problems;
}

// ตอนบันทึก: ปัญหาข้อแรก → DomainError ที่หน้าจอแปลเป็นข้อความได้
export function presetProblemError(problem: PresetProblem): DomainError {
    switch (problem.code) {
        case 'PACK_TYPE_UNAVAILABLE':
            return new PresetPackTypeUnavailableError();
        case 'ATTRIBUTE_REQUIRED':
            return new PresetAttributeRequiredError();
        case 'DUPLICATE_ITEM':
            return new PresetDuplicateItemError();
        case 'BALL_COUNT_MISMATCH':
        case 'NO_ITEMS':
            return new PresetBallCountMismatchError();
        default:
            return new PresetItemUnavailableError();
    }
}
