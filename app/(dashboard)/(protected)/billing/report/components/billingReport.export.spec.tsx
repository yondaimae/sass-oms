import {describe, it, expect} from 'vitest';
import {buildBillingReportCsvRows, buildBillingReportCsvContent, buildReportPeriodLabel, ReportWorkspaceInfo} from './billingReport.export';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';
import {REASON_INITIAL, REASON_CORRECTION, REASON_WAIVED} from '@/server/billing/domain/constants/auditReason.constant';

const makeCyclePeriod = (): IResponseBillingCyclePeriod => ({
    id: 'cycle-1',
    status: 'PUBLISHED',
    totalAmount: 8500,
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: new Date('2026-02-01T00:00:00Z'),
    dueDate: new Date('2026-02-05T00:00:00Z'),
    cycleMonth: 1,
    cycleYear: 2026,
    invoice: [
        {
            id: 'inv-1',
            roomId: 'room-1',
            roomName: 'A101',
            baseRent: 3000,
            grandTotal: 3400,
            status: 'DRAFT',
            meter: [],
            invoiceItems: [
                {id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: REASON_INITIAL},
                {id: 'item-2', name: 'ค่าน้ำประปา', amount: 100, category: 'UTILITY', isActive: true, reason: REASON_INITIAL},
                // item-3 superseded by item-4 (correction chain) — must be excluded from CSV
                {id: 'item-3', name: 'ค่าไฟฟ้า (เก่า)', amount: 999, category: 'UTILITY', isActive: false, reason: REASON_CORRECTION, referenceId: null},
                {id: 'item-4', name: 'ค่าไฟฟ้า', amount: 400, category: 'UTILITY', isActive: true, reason: REASON_CORRECTION, referenceId: 'item-3'},
            ],
        },
        {
            id: 'inv-2',
            roomId: 'room-2',
            roomName: 'A102',
            baseRent: 3000,
            grandTotal: 2800,
            status: 'PUBLISHED',
            meter: [],
            invoiceItems: [
                {id: 'item-5', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: REASON_INITIAL},
                {id: 'item-6', name: 'ส่วนลด, พิเศษ "VIP"', amount: -200, category: 'ADJUSTMENT', isActive: true, reason: REASON_INITIAL},
                // item-7 terminally removed (waived) — nothing supersedes it, must still appear in CSV
                {id: 'item-7', name: 'ค่าทำกุญแจหาย', amount: 300, category: 'SPECIAL_CHARGE', isActive: false, reason: REASON_WAIVED, referenceId: null},
            ],
        },
        {
            id: undefined,
            roomId: 'room-3',
            roomName: 'A103',
            baseRent: 3000,
            grandTotal: 0,
            status: undefined,
            meter: [],
            invoiceItems: [],
        },
    ],
});

const WORKSPACE: ReportWorkspaceInfo = {
    name: 'Sunrise Dormitory',
    address: '123 ถนนสุขุมวิท กรุงเทพฯ',
    phone: '02-123-4567',
    mobile: null,
};

describe('buildBillingReportCsvRows', () => {
    it('excludes an invoiceItem that has been superseded by a newer active item', () => {
        const rows = buildBillingReportCsvRows(makeCyclePeriod());
        expect(rows.some((row) => row.includes('ค่าไฟฟ้า (เก่า)'))).toBe(false);
    });

    it('Rule B: excludes rooms without an invoice (not yet billed) from CSV rows entirely', () => {
        const rows = buildBillingReportCsvRows(makeCyclePeriod());
        expect(rows.some((row) => row[0] === 'A103')).toBe(false);
    });

    it('includes a row for a terminally removed item, with "สถานะรายการ" indicating it is excluded from the total', () => {
        const rows = buildBillingReportCsvRows(makeCyclePeriod());
        const removedRow = rows.find((row) => row.includes('ค่าทำกุญแจหาย'));
        expect(removedRow).toBeTruthy();
        expect(removedRow).toContain('ยกเลิก/เลื่อนเก็บเงิน');
        expect(removedRow).toContain(REASON_WAIVED);
    });

    // Rule D
    it('inserts a "ยอดรวมห้องนี้" subtotal row after each room\'s line items', () => {
        const rows = buildBillingReportCsvRows(makeCyclePeriod());
        // room A101: item-1, item-2, item-4 (item-3 superseded/hidden) + 1 subtotal = 4 rows
        // room A102: item-5, item-6, item-7 (removed item included) + 1 subtotal = 4 rows
        expect(rows).toHaveLength(8);
        expect(rows[3]).toEqual(['A101', 'DRAFT', '', 'ยอดรวมห้องนี้', '', '', '', '3,400.00', 'ไม่มี']);
        expect(rows[7]).toEqual(['A102', 'PUBLISHED', '', 'ยอดรวมห้องนี้', '', '', '', '2,800.00', 'ไม่มี']);
    });

    it('returns an empty array when there is no billing cycle for the period', () => {
        expect(buildBillingReportCsvRows(null)).toEqual([]);
    });

    // Rule H/I/J (docs/fix/billing/report-slip-print-and-csv-export.md) — "มีสลิป" is a room-level fact,
    // shown only on the subtotal row, not repeated on every item row
    describe('"มีสลิป" indicator column', () => {
        const slip = {
            id: 'slip-1',
            slipUrl: 'https://signed.example/inv-1.png',
            amount: 3400,
            paymentDate: new Date('2026-01-05'),
        };

        it('Rule H: shows "มี" on the subtotal row when the room\'s invoice has a slip', () => {
            const cyclePeriod = makeCyclePeriod();
            cyclePeriod.invoice[0].slip = slip;
            const rows = buildBillingReportCsvRows(cyclePeriod);
            const subtotalRow = rows.find((row) => row.includes('ยอดรวมห้องนี้') && row[0] === 'A101');
            expect(subtotalRow?.[8]).toBe('มี');
        });

        it('Rule I: shows "ไม่มี" on the subtotal row when the room\'s invoice has no slip (null or undefined)', () => {
            const cyclePeriod = makeCyclePeriod();
            cyclePeriod.invoice[0].slip = null;
            const rows = buildBillingReportCsvRows(cyclePeriod);
            const subtotalRow = rows.find((row) => row.includes('ยอดรวมห้องนี้') && row[0] === 'A101');
            expect(subtotalRow?.[8]).toBe('ไม่มี');
        });

        it('Rule J: leaves the "มีสลิป" column blank on item rows, even for a room with a slip', () => {
            const cyclePeriod = makeCyclePeriod();
            cyclePeriod.invoice[0].slip = slip;
            const rows = buildBillingReportCsvRows(cyclePeriod);
            const itemRow = rows.find((row) => row.includes('ค่าเช่าห้อง') && row[0] === 'A101');
            expect(itemRow?.[8]).toBe('');
        });
    });
});

describe('buildReportPeriodLabel', () => {
    // Rule B
    it('builds a period label from cyclePeriod.cycleMonth/cycleYear/status', () => {
        expect(buildReportPeriodLabel(makeCyclePeriod())).toBe('รายงานบิลประจำเดือน มกราคม 2026 (สถานะ: PUBLISHED)');
    });

    it('returns null when cyclePeriod has no cycleMonth/cycleYear', () => {
        expect(buildReportPeriodLabel(null)).toBeNull();
        expect(buildReportPeriodLabel({...makeCyclePeriod(), cycleMonth: undefined, cycleYear: undefined})).toBeNull();
    });

    it('omits the status suffix when cyclePeriod.status is undefined', () => {
        expect(buildReportPeriodLabel({...makeCyclePeriod(), status: undefined})).toBe('รายงานบิลประจำเดือน มกราคม 2026');
    });
});

describe('buildBillingReportCsvContent', () => {
    // Rule A
    it('includes workspace name/address/phone as header rows before the column header when workspace info is provided', () => {
        const content = buildBillingReportCsvContent(makeCyclePeriod(), WORKSPACE);
        const lines = content.split('\n');
        expect(lines[0]).toBe('Sunrise Dormitory');
        expect(lines[1]).toBe('ที่อยู่: 123 ถนนสุขุมวิท กรุงเทพฯ');
        expect(lines[2]).toBe('โทร: 02-123-4567');
        expect(lines[3]).toBe('รายงานบิลประจำเดือน มกราคม 2026 (สถานะ: PUBLISHED)');
        expect(lines[4]).toBe(''); // blank separator
        expect(lines[5]).toBe('ห้อง,สถานะบิล,หมวดหมู่,รายการ,จำนวนเงิน,สถานะรายการ,เหตุผล,ยอดรวมห้อง,มีสลิป');
    });

    // Rule C
    it('omits a header row for a workspace field that is missing, without leaving a blank line for it', () => {
        const content = buildBillingReportCsvContent(makeCyclePeriod(), {name: 'Sunrise Dormitory', address: null, phone: null, mobile: null});
        const lines = content.split('\n');
        expect(lines[0]).toBe('Sunrise Dormitory');
        expect(lines[1]).toBe('รายงานบิลประจำเดือน มกราคม 2026 (สถานะ: PUBLISHED)');
        expect(lines[2]).toBe('');
        expect(lines[3]).toBe('ห้อง,สถานะบิล,หมวดหมู่,รายการ,จำนวนเงิน,สถานะรายการ,เหตุผล,ยอดรวมห้อง,มีสลิป');
    });

    it('produces the column header as the very first line when there is no workspace and no period info', () => {
        const content = buildBillingReportCsvContent(null, null);
        const lines = content.split('\n');
        expect(lines[0]).toBe('ห้อง,สถานะบิล,หมวดหมู่,รายการ,จำนวนเงิน,สถานะรายการ,เหตุผล,ยอดรวมห้อง,มีสลิป');
    });

    it('Rule E: escapes values containing commas and quotes per RFC4180-style CSV quoting', () => {
        const content = buildBillingReportCsvContent(makeCyclePeriod());
        expect(content).toContain('"ส่วนลด, พิเศษ ""VIP"""');
    });
});
