import {specialChargeDateOfCycle} from "@/server/billing/domain/services/specialChargeDate.policy";

// ตัดสินว่าค่าใช้จ่ายพิเศษแถวไหนต้องย้ายวันที่ — ใช้โดย prisma/fix-special-charge-cycle-date.ts (แยกเป็น pure function ให้ test ได้)
// docs/fix/billing/special-charge-cycle-date.md
export interface ChargeRow {
    id: string;
    occurredAt: Date;
}

// รายการบิลที่อ้างแถวนี้ (รวมบิลร่างที่ลบไปแล้ว) พร้อมเดือนของรอบ
export interface ChargeBillLink {
    chargeId: string;
    cycleMonth: number;
    cycleYear: number;
}

export interface SpecialChargeDatePlan {
    fixes: { id: string; from: Date; to: Date }[];
    ambiguous: string[];
}

// เดือนของ date ตามเขตเวลาที่ระบุ — generation อ่านตามเวลาของ server (UTC บน production) แต่ dev รันเวลาไทย ต้องอยู่ในเดือนทั้งสองแบบ
const monthIn = (date: Date, timeZone: string) => {
    const [year, month] = date.toLocaleDateString('en-CA', {timeZone, year: 'numeric', month: '2-digit'}).split('-').map(Number);
    return {year, month};
};
const isInMonth = (date: Date, cycleMonth: number, cycleYear: number) =>
    ['UTC', 'Asia/Bangkok'].every((timeZone) => {
        const {year, month} = monthIn(date, timeZone);
        return year === cycleYear && month === cycleMonth;
    });

// แถวที่อยู่บนบิลของเดือนเดียว แต่ลงวันที่นอกเดือนนั้น → ย้ายไปวันที่ 1 ของเดือนบิล (ลบบิลร่างแล้วสร้างใหม่จะอ่านเจอ)
// อยู่บนบิลหลายเดือน = ไม่เดา รายงานให้ดูเอง; ไม่อยู่บนบิลไหน = คิดตามวันที่ของตัวเองอยู่แล้ว ไม่แตะ
export const planSpecialChargeDateFixes = (charges: ChargeRow[], links: ChargeBillLink[]): SpecialChargeDatePlan => {
    const monthsOf = new Map<string, Set<string>>();
    for (const link of links) {
        const months = monthsOf.get(link.chargeId) ?? new Set<string>();
        months.add(`${link.cycleYear}-${link.cycleMonth}`);
        monthsOf.set(link.chargeId, months);
    }

    const plan: SpecialChargeDatePlan = {fixes: [], ambiguous: []};
    for (const charge of charges) {
        const months = monthsOf.get(charge.id);
        if (!months) continue;
        if (months.size > 1) {
            plan.ambiguous.push(charge.id);
            continue;
        }
        const [cycleYear, cycleMonth] = [...months][0].split('-').map(Number);
        if (isInMonth(charge.occurredAt, cycleMonth, cycleYear)) continue;
        plan.fixes.push({id: charge.id, from: charge.occurredAt, to: specialChargeDateOfCycle(cycleMonth, cycleYear)});
    }
    return plan;
};
