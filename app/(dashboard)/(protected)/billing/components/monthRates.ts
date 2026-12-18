// อัตราค่าน้ำ/ไฟที่ใช้จริงของเดือน = ราคาบนเลขมิเตอร์ของเดือนนั้น (ไม่ใช่อัตราจากการตั้งค่า) — เดือนเดียวมีหลายอัตราได้
// (เปลี่ยนอัตราหลังบิลบางห้องเผยแพร่/ชำระแล้ว) release v0.10.0 ข้อ 6 — docs/feature/billing/show-month-rates.md

export type MonthRateUtility = 'WATER' | 'ELECTRIC';

export interface MonthRate {
    unitPrice: number;
    roomCount: number;
}

export type MonthRates = Record<MonthRateUtility, MonthRate[]>;

interface MonthRateRow {
    roomId: string;
    meter: { type: MonthRateUtility; unitPrice: number }[];
}

// ราคาต่อหน่วยเก็บ 4 ตำแหน่ง — เทียบที่ความละเอียดนั้น กันเศษทศนิยมของ float แยกอัตราเดียวกันเป็นสองอัตรา
const priceKey = (unitPrice: number) => Math.round(unitPrice * 10_000);

const summarize = (rows: MonthRateRow[], type: MonthRateUtility): MonthRate[] => {
    const rooms = new Map<number, { unitPrice: number; roomIds: Set<string> }>();
    for (const row of rows) {
        for (const reading of row.meter) {
            if (reading.type !== type) continue;
            const key = priceKey(reading.unitPrice);
            const group = rooms.get(key) ?? {unitPrice: key / 10_000, roomIds: new Set<string>()};
            group.roomIds.add(row.roomId);
            rooms.set(key, group);
        }
    }
    return Array.from(rooms.values())
        .map(({unitPrice, roomIds}) => ({unitPrice, roomCount: roomIds.size}))
        .sort((a, b) => b.roomCount - a.roomCount || a.unitPrice - b.unitPrice);
};

export function summarizeMonthRates(rows: MonthRateRow[]): MonthRates {
    return {WATER: summarize(rows, 'WATER'), ELECTRIC: summarize(rows, 'ELECTRIC')};
}
