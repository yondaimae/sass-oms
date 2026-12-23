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
