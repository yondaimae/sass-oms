import {describe, it, expect} from 'vitest';
import {planSpecialChargeDateFixes} from './specialChargeCycleDate';
import {specialChargeDateOfCycle} from '@/server/billing/domain/services/specialChargeDate.policy';

const OCT = {cycleMonth: 10, cycleYear: 2026};
const SEP = {cycleMonth: 9, cycleYear: 2026};

// backfill ค่าใช้จ่ายพิเศษที่ลงวันที่นอกเดือนของบิลที่มันอยู่ — docs/fix/billing/special-charge-cycle-date.md
describe('planSpecialChargeDateFixes', () => {
    it('Rule SC-E: moves a charge dated on the cycle start date (26 Sep) onto day 1 of the month of the bill it is on (Oct)', () => {
        const plan = planSpecialChargeDateFixes(
            [{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 26))}],
            [{chargeId: 'c1', ...OCT}],
        );

        expect(plan.fixes).toEqual([{id: 'c1', from: new Date(Date.UTC(2026, 8, 26)), to: specialChargeDateOfCycle(10, 2026)}]);
        expect(plan.ambiguous).toEqual([]);
    });

    it('Rule SC-E: also moves a charge whose only bill was a deleted draft (it must come back when the draft is recreated)', () => {
        const plan = planSpecialChargeDateFixes(
            [{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 26))}],
            [{chargeId: 'c1', ...OCT}, {chargeId: 'c1', ...OCT}],
        );

        expect(plan.fixes.map((fix) => fix.id)).toEqual(['c1']);
    });

    it('Rule SC-E: leaves a charge already dated inside its bill month untouched, keeping the date the owner picked', () => {
        const plan = planSpecialChargeDateFixes(
            [{id: 'c1', occurredAt: new Date(Date.UTC(2026, 9, 15))}],
            [{chargeId: 'c1', ...OCT}],
        );

        expect(plan.fixes).toEqual([]);
    });

    it('Rule SC-E: moves a charge that is inside the month in one time zone but not the other (server UTC vs Thai time)', () => {
        // 1 ต.ค. 03:00 เวลาไทย = 30 ก.ย. 20:00 UTC — บน server (UTC) generation ของ ต.ค. อ่านไม่เจอ
        const plan = planSpecialChargeDateFixes(
            [{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 30, 20))}],
            [{chargeId: 'c1', ...OCT}],
        );

        expect(plan.fixes.map((fix) => fix.to)).toEqual([specialChargeDateOfCycle(10, 2026)]);
    });

    it('Rule SC-E: does not guess when a charge is on bills of two different months — reports it instead', () => {
        const plan = planSpecialChargeDateFixes(
            [{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 26))}],
            [{chargeId: 'c1', ...OCT}, {chargeId: 'c1', ...SEP}],
        );

        expect(plan.fixes).toEqual([]);
        expect(plan.ambiguous).toEqual(['c1']);
    });

    it('leaves a charge that is on no bill alone (it is billed by its own date)', () => {
        const plan = planSpecialChargeDateFixes([{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 26))}], []);

        expect(plan.fixes).toEqual([]);
        expect(plan.ambiguous).toEqual([]);
    });

    it('is idempotent: a second run finds nothing to move', () => {
        const first = planSpecialChargeDateFixes([{id: 'c1', occurredAt: new Date(Date.UTC(2026, 8, 26))}], [{chargeId: 'c1', ...OCT}]);
        const second = planSpecialChargeDateFixes([{id: 'c1', occurredAt: first.fixes[0].to}], [{chargeId: 'c1', ...OCT}]);

        expect(second.fixes).toEqual([]);
    });
});
