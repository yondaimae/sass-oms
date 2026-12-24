// B5 — สรุปยอดที่ต้องทำ (แท็บ "ทำ") — pure function — docs/feature/bakery/B5-production-tab.md กติกา 3, 4, 7
// รับแถวที่ repository groupBy มาแล้ว (คู่แป้ง/ไส้ + ชื่อ ณ ตอนสั่ง) → รวมตาม id · ชื่อจากออเดอร์ล่าสุด · จัดกลุ่มตามแป้ง · เรียง
export interface ProductionItemRow {
    productId: string;
    productAttributeId: string | null;
    productName: string;
    attributeName: string | null;
    ballCount: number;
    latestAt: Date; // createdAt ล่าสุดของแถวกลุ่มนี้ — ใช้เลือกชื่อเมื่อ id เดียวกันมีหลายชื่อ
}

export interface ProductionItemSummary {
    productAttributeId: string | null;
    attributeName: string | null;
    ballCount: number;
}

export interface ProductionGroup {
    productId: string;
    productName: string;
    totalBalls: number;
    items: ProductionItemSummary[];
}

export interface ProductionSummary {
    groups: ProductionGroup[];
    totalBalls: number;
}

const compareThai = (a: string, b: string) => a.localeCompare(b, 'th');

export function summarizeProduction(rows: ProductionItemRow[]): ProductionSummary {
    const products = new Map<string, { name: string; nameAt: number; pairs: Map<string, { item: ProductionItemSummary; nameAt: number }> }>();
    for (const row of rows) {
        const at = row.latestAt.getTime();
        let product = products.get(row.productId);
        if (!product) {
            product = {name: row.productName, nameAt: at, pairs: new Map()};
            products.set(row.productId, product);
        } else if (at > product.nameAt) {
            product.name = row.productName;
            product.nameAt = at;
        }
        const key = row.productAttributeId ?? '';
        const pair = product.pairs.get(key);
        if (!pair) {
            product.pairs.set(key, {item: {productAttributeId: row.productAttributeId, attributeName: row.attributeName, ballCount: row.ballCount}, nameAt: at});
        } else {
            pair.item.ballCount += row.ballCount;
            if (at > pair.nameAt) {
                pair.item.attributeName = row.attributeName;
                pair.nameAt = at;
            }
        }
    }

    const groups = [...products.entries()].map(([productId, product]): ProductionGroup => {
        const items = [...product.pairs.values()].map((pair) => pair.item).sort((a, b) => {
            if (a.productAttributeId === null) return -1;
            if (b.productAttributeId === null) return 1;
            return compareThai(a.attributeName ?? '', b.attributeName ?? '');
        });
        return {productId, productName: product.name, totalBalls: items.reduce((sum, item) => sum + item.ballCount, 0), items};
    }).sort((a, b) => compareThai(a.productName, b.productName));

    return {groups, totalBalls: groups.reduce((sum, group) => sum + group.totalBalls, 0)};
}

// B7 รอบ 5 — คอลัมน์แป้งของแท็บ "ทำ" มาจากตาราง Product (catalog) — docs/feature/bakery/B7-production-week.md
// 1) แป้งที่เปิดอยู่ทั้งหมดตามลำดับ catalog ด้วยชื่อปัจจุบัน 2) แป้งที่มีแถวในหน้าต่างแต่ไม่อยู่ใน catalog (ปิด/ลบแล้ว ยังค้างในออเดอร์)
// ด้วยชื่อ ณ ตอนสั่งของแถวล่าสุด เรียงชื่อไทย → ทุกแป้งที่มีลูกอยู่ใน doughs เสมอ (ผลรวมตาม doughs = ยอดรวม)
export interface ProductionDough {
    productId: string;
    name: string;
}

export function buildProductionDoughs(catalogProducts: { id: string; name: string }[], rows: ProductionItemRow[]): ProductionDough[] {
    const doughs: ProductionDough[] = catalogProducts.map((product) => ({productId: product.id, name: product.name}));
    const known = new Set(doughs.map((dough) => dough.productId));
    const extra = new Map<string, { name: string; at: number }>();
    for (const row of rows) {
        if (known.has(row.productId)) continue;
        const at = row.latestAt.getTime();
        const current = extra.get(row.productId);
        if (!current || at > current.at) extra.set(row.productId, {name: row.productName, at});
    }
    const appended = [...extra.entries()]
        .map(([productId, value]) => ({productId, name: value.name}))
        .sort((a, b) => compareThai(a.name, b.name));
    return [...doughs, ...appended];
}

// เรียงกลุ่มตามลำดับ doughs และใช้ชื่อเดียวกับหัวคอลัมน์ (หัวกับการ์ดที่กางตรงกัน) · ไม่เติมแป้งที่ไม่มีลูก
export function alignGroupsToDoughs(groups: ProductionGroup[], doughs: ProductionDough[]): ProductionGroup[] {
    const order = new Map(doughs.map((dough, index) => [dough.productId, index]));
    const names = new Map(doughs.map((dough) => [dough.productId, dough.name]));
    return groups
        .map((group) => ({...group, productName: names.get(group.productId) ?? group.productName}))
        .sort((a, b) => (order.get(a.productId) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.productId) ?? Number.MAX_SAFE_INTEGER));
}

// B8 R4 — "รวมต่อไส้" ข้ามแป้ง — docs/feature/bakery/B8-production-range.md
// ไส้ (ProductAttribute) เป็นของแป้งแต่ละตัว: ชื่อเดียวกันคนละแป้ง = คนละ id → รวมด้วยชื่อที่ trim แล้ว
// รับกลุ่มจาก summarizeProduction (เลือกชื่อล่าสุดต่อ id แล้ว) · ไม่มีไส้ = ไม่อยู่ในรายการ (ยังอยู่ในยอดแป้ง/ยอดรวม) · เรียงชื่อไทย
export interface ProductionFillingTotal {
    name: string;
    ballCount: number;
}

export function mergeFillingsByName(groups: ProductionGroup[]): ProductionFillingTotal[] {
    const totals = new Map<string, number>();
    for (const group of groups) {
        for (const item of group.items) {
            const name = item.productAttributeId === null ? '' : (item.attributeName ?? '').trim();
            if (!name) continue;
            totals.set(name, (totals.get(name) ?? 0) + item.ballCount);
        }
    }
    return [...totals.entries()]
        .map(([name, ballCount]) => ({name, ballCount}))
        .sort((a, b) => compareThai(a.name, b.name));
}
