import {describe, it, expect} from 'vitest';
import {alignGroupsToDoughs, buildProductionDoughs, mergeFillingsByName, ProductionItemRow, summarizeProduction} from './productionSummary.service';

// B5 — สรุปยอดที่ต้องทำของวันนั้น (docs/feature/bakery/B5-production-tab.md กติกา 3, 4, 7)
const row = (props: Partial<ProductionItemRow>): ProductionItemRow => ({
    productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
    ballCount: 10, latestAt: new Date('2026-12-20T01:00:00Z'), ...props,
});

describe('summarizeProduction() — B5', () => {
    it('Rule A: รวมคู่ (แป้ง, ไส้) เดียวกันจากหลายออเดอร์เป็นแถวเดียว', () => {
        // repository groupBy ด้วยชื่อด้วย — คู่ id เดียวกันอาจมาหลายแถว
        const summary = summarizeProduction([row({ballCount: 30}), row({ballCount: 15})]);
        expect(summary.groups).toHaveLength(1);
        expect(summary.groups[0].items).toEqual([{productAttributeId: 'a-dark', attributeName: 'ดาร์กช็อก', ballCount: 45}]);
    });

    it('Rule A: แป้งไม่มีไส้เป็นแถวของตัวเอง ไม่ปนกับไส้', () => {
        const summary = summarizeProduction([row({ballCount: 10}), row({productAttributeId: null, attributeName: null, ballCount: 4})]);
        expect(summary.groups[0].items).toEqual([
            {productAttributeId: null, attributeName: null, ballCount: 4},
            {productAttributeId: 'a-dark', attributeName: 'ดาร์กช็อก', ballCount: 10},
        ]);
    });

    it('Rule B: id เดียวกันมีหลายชื่อ → ใช้ชื่อจากออเดอร์ล่าสุด', () => {
        const summary = summarizeProduction([
            row({productName: 'แป้งกะทิเก่า', attributeName: 'ดาร์ก', ballCount: 5, latestAt: new Date('2026-12-01T00:00:00Z')}),
            row({productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 7, latestAt: new Date('2026-12-19T00:00:00Z')}),
        ]);
        expect(summary.groups).toEqual([{
            productId: 'p-kati', productName: 'แป้งกะทิ', totalBalls: 12,
            items: [{productAttributeId: 'a-dark', attributeName: 'ดาร์กช็อก', ballCount: 12}],
        }]);
    });

    it('Rule C: ยอดต่อแป้ง = ผลรวมไส้ของแป้งนั้น · ยอดทั้งวัน = ผลรวมทุกแถว', () => {
        const summary = summarizeProduction([
            row({ballCount: 45}),
            row({productAttributeId: 'a-taro', attributeName: 'เผือก', ballCount: 20}),
            row({productId: 'p-plain', productAttributeId: null, productName: 'แป้งธรรมดา', attributeName: null, ballCount: 10}),
        ]);
        expect(summary.groups.map(({productName, totalBalls}) => ({productName, totalBalls}))).toEqual([
            {productName: 'แป้งกะทิ', totalBalls: 65},
            {productName: 'แป้งธรรมดา', totalBalls: 10},
        ]);
        expect(summary.totalBalls).toBe(75);
    });

    it('Rule D: เรียงแป้งตามชื่อ · ในแป้งเดียวกัน แป้งไม่มีไส้ก่อน แล้วไส้ตามชื่อ', () => {
        const summary = summarizeProduction([
            row({productId: 'p-z', productName: 'แป้งใบเตย', productAttributeId: null, attributeName: null}),
            row({productAttributeId: 'a-taro', attributeName: 'เผือก'}),
            row({productAttributeId: 'a-corn', attributeName: 'ข้าวโพด'}),
            row({productAttributeId: null, attributeName: null}),
        ]);
        expect(summary.groups.map((group) => group.productName)).toEqual(['แป้งกะทิ', 'แป้งใบเตย']);
        expect(summary.groups[0].items.map((item) => item.attributeName)).toEqual([null, 'ข้าวโพด', 'เผือก']);
    });

    it('ไม่มีแถว → ว่าง ยอด 0', () => {
        expect(summarizeProduction([])).toEqual({groups: [], totalBalls: 0});
    });
});

// B7 รอบ 5 — คอลัมน์แป้งมาจากตาราง Product (catalog) + แป้งที่ปิด/ลบแล้วแต่ยังมีออเดอร์ค้างในหน้าต่าง
describe('buildProductionDoughs() / alignGroupsToDoughs() — B7 รอบ 5', () => {
    const catalog = [{id: 'p-thai', name: 'แป้งชาไทย'}, {id: 'p-kati', name: 'แป้งกะทิ'}, {id: 'p-plain', name: 'แป้งธรรมดา'}];
    const sumOver = (doughs: { productId: string }[], groups: { productId: string; totalBalls: number }[]) =>
        doughs.reduce((sum, dough) => sum + (groups.find((group) => group.productId === dough.productId)?.totalBalls ?? 0), 0);

    it('ไม่มีออเดอร์ → แป้งที่เปิดอยู่ทั้งหมดตามลำดับ catalog', () => {
        expect(buildProductionDoughs(catalog, [])).toEqual([
            {productId: 'p-thai', name: 'แป้งชาไทย'}, {productId: 'p-kati', name: 'แป้งกะทิ'}, {productId: 'p-plain', name: 'แป้งธรรมดา'},
        ]);
    });

    it('แป้งที่เปลี่ยนชื่อ → ใช้ชื่อปัจจุบันจาก Product (ไม่ใช่ชื่อ ณ ตอนสั่ง) ทั้งหัวคอลัมน์และการ์ดที่กาง', () => {
        const rows = [row({productName: 'แป้งกะทิ (ชื่อเก่า)', ballCount: 7})];
        const doughs = buildProductionDoughs(catalog, rows);
        expect(doughs.find((dough) => dough.productId === 'p-kati')?.name).toBe('แป้งกะทิ');
        const groups = alignGroupsToDoughs(summarizeProduction(rows).groups, doughs);
        expect(groups[0].productName).toBe('แป้งกะทิ');
    });

    it('แป้งที่ปิด/ลบแล้วแต่มีออเดอร์ค้าง → ต่อท้ายด้วยชื่อ ณ ตอนสั่ง เรียงชื่อไทย · ที่ปิดแต่ไม่มีออเดอร์ → ไม่มี', () => {
        const rows = [
            row({productId: 'p-old-b', productName: 'แป้งเผือก', attributeName: null, productAttributeId: null}),
            row({productId: 'p-old-a', productName: 'แป้งข้าวโพด', attributeName: null, productAttributeId: null}),
        ];
        const doughs = buildProductionDoughs(catalog, rows);
        expect(doughs.map((dough) => dough.productId)).toEqual(['p-thai', 'p-kati', 'p-plain', 'p-old-a', 'p-old-b']);
        expect(doughs.slice(3).map((dough) => dough.name)).toEqual(['แป้งข้าวโพด', 'แป้งเผือก']);
        expect(doughs.some((dough) => dough.productId === 'p-never')).toBe(false);
    });

    it('แป้งนอก catalog ที่มีหลายชื่อ → ใช้ชื่อจากแถวล่าสุด', () => {
        const rows = [
            row({productId: 'p-old', productName: 'ชื่อเก่า', latestAt: new Date('2026-12-01T00:00:00Z')}),
            row({productId: 'p-old', productName: 'ชื่อใหม่', latestAt: new Date('2026-12-10T00:00:00Z')}),
        ];
        expect(buildProductionDoughs([], rows)).toEqual([{productId: 'p-old', name: 'ชื่อใหม่'}]);
    });

    it('alignGroupsToDoughs: เรียงกลุ่มตามลำดับ doughs (ไม่ใช่ตามชื่อ) · ไม่เติมแป้งที่ไม่มีลูก', () => {
        const rows = [row({productId: 'p-plain', productName: 'แป้งธรรมดา'}), row({productId: 'p-thai', productName: 'แป้งชาไทย'})];
        const doughs = buildProductionDoughs(catalog, rows);
        expect(alignGroupsToDoughs(summarizeProduction(rows).groups, doughs).map((group) => group.productId)).toEqual(['p-thai', 'p-plain']);
    });

    it('INVARIANT: ผลรวมตาม doughs = ยอดลูกทั้งหมด (รวมแป้งนอก catalog)', () => {
        const rows = [row({ballCount: 30}), row({productId: 'p-gone', productName: 'แป้งลบแล้ว', ballCount: 12}), row({productId: 'p-thai', productName: 'แป้งชาไทย', ballCount: 5})];
        const summary = summarizeProduction(rows);
        const doughs = buildProductionDoughs(catalog, rows);
        expect(sumOver(doughs, alignGroupsToDoughs(summary.groups, doughs))).toBe(summary.totalBalls);
        expect(summary.totalBalls).toBe(47);
    });
});

// B8 R4 — รวมต่อไส้ข้ามแป้งด้วยชื่อ (ไส้เป็นของแป้งแต่ละตัว: ชื่อเดียวกันคนละ id) — docs/feature/bakery/B8-production-range.md
describe('mergeFillingsByName() — B8', () => {
    it('R4: แป้งกะทิ ดาร์กช็อค 100 + แป้งชาไทย ดาร์กช็อค 218 → ดาร์กช็อค 318 นับครั้งเดียว', () => {
        const summary = summarizeProduction([
            row({productId: 'p-kati', productAttributeId: 'a-kati-dark', attributeName: 'ดาร์กช็อค', ballCount: 100}),
            row({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a-thai-dark', attributeName: 'ดาร์กช็อค', ballCount: 218}),
        ]);
        expect(mergeFillingsByName(summary.groups)).toEqual([{name: 'ดาร์กช็อค', ballCount: 318}]);
    });

    it('R4: รวมด้วยชื่อที่ trim แล้ว (ช่องว่างหน้า/หลังไม่แยกไส้)', () => {
        const summary = summarizeProduction([
            row({productId: 'p-kati', productAttributeId: 'a1', attributeName: ' ครีมชีส', ballCount: 5}),
            row({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a2', attributeName: 'ครีมชีส  ', ballCount: 7}),
        ]);
        expect(mergeFillingsByName(summary.groups)).toEqual([{name: 'ครีมชีส', ballCount: 12}]);
    });

    it('R4: ใช้ชื่อล่าสุดต่อ id จาก summarizeProduction (เปลี่ยนชื่อไส้แล้วรวมกับชื่อใหม่)', () => {
        const summary = summarizeProduction([
            row({productId: 'p-kati', productAttributeId: 'a1', attributeName: 'ดาร์กช็อก', ballCount: 3, latestAt: new Date('2026-12-01T00:00:00Z')}),
            row({productId: 'p-kati', productAttributeId: 'a1', attributeName: 'ดาร์กช็อค', ballCount: 4, latestAt: new Date('2026-12-05T00:00:00Z')}),
            row({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a2', attributeName: 'ดาร์กช็อค', ballCount: 10}),
        ]);
        expect(mergeFillingsByName(summary.groups)).toEqual([{name: 'ดาร์กช็อค', ballCount: 17}]);
    });

    it('R4: แป้งไม่มีไส้ไม่อยู่ในรายการไส้ แต่ยังอยู่ในยอดแป้ง/ยอดรวม', () => {
        const summary = summarizeProduction([
            row({productId: 'p-plain', productName: 'แป้งธรรมดา', productAttributeId: null, attributeName: null, ballCount: 9}),
            row({productId: 'p-kati', productAttributeId: 'a1', attributeName: 'ใบเตย', ballCount: 2}),
        ]);
        expect(mergeFillingsByName(summary.groups)).toEqual([{name: 'ใบเตย', ballCount: 2}]);
        expect(summary.totalBalls).toBe(11);
    });

    it('R4: เรียงตามชื่อไทย', () => {
        const summary = summarizeProduction([
            row({productAttributeId: 'a1', attributeName: 'ใบเตย', ballCount: 1}),
            row({productAttributeId: 'a2', attributeName: 'กาแฟ', ballCount: 1}),
            row({productAttributeId: 'a3', attributeName: 'ดาร์กช็อค', ballCount: 1}),
        ]);
        expect(mergeFillingsByName(summary.groups).map((filling) => filling.name)).toEqual(['กาแฟ', 'ดาร์กช็อค', 'ใบเตย']);
    });

    it('ไม่มีกลุ่ม → รายการว่าง', () => {
        expect(mergeFillingsByName([])).toEqual([]);
    });
});
