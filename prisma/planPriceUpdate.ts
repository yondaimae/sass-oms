// logic ปรับราคาแผนในแถวเดิมให้ตรงแคตตาล็อก แยกเป็น pure function ให้ test ได้ — คืนเฉพาะแผนที่ราคาต่างจากแคตตาล็อก
// (S2b ลบสคริปต์ครั้งเดียวของ Dorm update-plan-prices-2026-11.ts — คง logic กลางนี้ไว้ให้สคริปต์ปรับราคาครั้งถัดไปใช้)
// จึงรันซ้ำได้ (idempotent) ดู docs/feature/tenant/plan-price-charm-2026-11.md
export interface PlanPrice {
    id: string;
    price: number;
}

export interface PlanPriceChange {
    id: string;
    from: number;
    to: number;
}

// แผนนอกแคตตาล็อก (FreeTrial/Reference) ไม่แตะ; แผนในแคตตาล็อกที่ไม่มีแถวใน DB รายงานเป็น missing (ไม่สร้าง — ให้รัน seed ก่อน)
export function planPriceChanges(rows: PlanPrice[], catalog: PlanPrice[]): { changes: PlanPriceChange[]; missing: string[] } {
    const current = new Map(rows.map((row) => [row.id, row.price]));
    const changes: PlanPriceChange[] = [];
    const missing: string[] = [];
    for (const {id, price} of catalog) {
        const from = current.get(id);
        if (from === undefined) missing.push(id);
        else if (from !== price) changes.push({id, from, to: price});
    }
    return {changes, missing};
}

// แผนที่ไม่มีแถวใน DB = fail เสมอ (ต้อง seed ก่อน); ราคายังไม่ตรง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
// ดู docs/feature/ops/data-script-runner.md Rule E
export function priceCheckExitCode(plan: { changes: PlanPriceChange[]; missing: string[] }, {expectNone}: { expectNone: boolean }): 0 | 1 {
    if (plan.missing.length > 0) return 1;
    return expectNone && plan.changes.length > 0 ? 1 : 0;
}
