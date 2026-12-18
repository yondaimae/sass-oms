import {describe, expect, it} from 'vitest';
import {bangkokToday, defaultCycle, isCycleOpen, previousMonth} from './billingMonth';

// เวลาไทย = UTC+7 — เที่ยงวันตามเวลาไทยคือ 05:00Z ดู docs/fix/billing/record-and-bill-after-cutoff.md
const bkk = (isoDate: string, time = '12:00') => new Date(`${isoDate}T${time}:00+07:00`);
const CUT_OFF = 25;

describe('isCycleOpen — Rule A: month M opens on its own cut-off day and never closes', () => {
    it('opens October on 1 Nov — the month after its cut-off', () => {
        expect(isCycleOpen(CUT_OFF, 10, 2026, bkk('2026-11-01'))).toBe(true);
    });

    it('keeps November closed on 24 Nov', () => {
        expect(isCycleOpen(CUT_OFF, 11, 2026, bkk('2026-11-24', '23:59'))).toBe(false);
    });

    it('opens November on 25 Nov', () => {
        expect(isCycleOpen(CUT_OFF, 11, 2026, bkk('2026-11-25', '00:00'))).toBe(true);
    });

    it('keeps October open months later while it is not billed', () => {
        expect(isCycleOpen(CUT_OFF, 10, 2026, bkk('2027-01-15'))).toBe(true);
    });

    it('keeps a future month closed even after this month cut-off — December on 26 Oct', () => {
        expect(isCycleOpen(CUT_OFF, 12, 2026, bkk('2026-10-26'))).toBe(false);
    });

    it('keeps next year closed — January 2027 on 26 Dec 2026', () => {
        expect(isCycleOpen(CUT_OFF, 1, 2027, bkk('2026-12-26'))).toBe(false);
    });

    it('clamps cut-off 31 to the last day of a 30-day month', () => {
        expect(isCycleOpen(31, 11, 2026, bkk('2026-11-30'))).toBe(true);
        expect(isCycleOpen(31, 11, 2026, bkk('2026-11-29'))).toBe(false);
    });

    it('clamps cut-off 30 to 28 Feb in a non-leap year', () => {
        expect(isCycleOpen(30, 2, 2027, bkk('2027-02-28'))).toBe(true);
    });

    it('uses Bangkok date — 24 Nov 18:00 UTC is already 25 Nov in Bangkok', () => {
        expect(isCycleOpen(CUT_OFF, 10, 2026, new Date('2026-10-24T18:00:00Z'))).toBe(true);
        expect(isCycleOpen(CUT_OFF, 11, 2026, new Date('2026-11-24T18:00:00Z'))).toBe(true);
        expect(isCycleOpen(CUT_OFF, 11, 2026, new Date('2026-11-24T16:59:00Z'))).toBe(false);
    });

    it('does not block when cut-off is not configured (0)', () => {
        expect(isCycleOpen(0, 11, 2026, bkk('2026-11-01'))).toBe(true);
    });
});

describe('defaultCycle — Rule B: the month a page opens on', () => {
    it('defaults to October on 1 Nov when October has no cycle', () => {
        expect(defaultCycle(CUT_OFF, bkk('2026-11-01'), false)).toEqual({cycleMonth: 10, cycleYear: 2026});
    });

    it('defaults to November on 1 Nov when October is already billed', () => {
        expect(defaultCycle(CUT_OFF, bkk('2026-11-01'), true)).toEqual({cycleMonth: 11, cycleYear: 2026});
    });

    it('defaults to November on 25 Nov even if October has no cycle', () => {
        expect(defaultCycle(CUT_OFF, bkk('2026-11-25'), false)).toEqual({cycleMonth: 11, cycleYear: 2026});
    });

    it('defaults a new dorm signing up on 1 Nov to October', () => {
        // หอใหม่ยังไม่มีรอบบิลเลย = เดือนก่อนหน้าไม่มีรอบ
        expect(defaultCycle(CUT_OFF, bkk('2026-11-01'), false)).toEqual({cycleMonth: 10, cycleYear: 2026});
    });

    it('rolls back across the year — 1 Jan defaults to December of last year', () => {
        expect(defaultCycle(CUT_OFF, bkk('2027-01-01'), false)).toEqual({cycleMonth: 12, cycleYear: 2026});
    });

    it('uses the current month when cut-off is not configured (0)', () => {
        expect(defaultCycle(0, bkk('2026-11-01'), false)).toEqual({cycleMonth: 11, cycleYear: 2026});
    });
});

describe('calendar helpers', () => {
    it('bangkokToday reads the date in Bangkok, not the server timezone', () => {
        expect(bangkokToday(new Date('2026-10-31T18:00:00Z'))).toEqual({year: 2026, month: 11, day: 1});
    });

    it('previousMonth rolls January back to December of the previous year', () => {
        expect(previousMonth(1, 2027)).toEqual({cycleMonth: 12, cycleYear: 2026});
        expect(previousMonth(11, 2026)).toEqual({cycleMonth: 10, cycleYear: 2026});
    });
});
