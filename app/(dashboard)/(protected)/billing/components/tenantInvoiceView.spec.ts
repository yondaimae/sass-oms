import {describe, expect, it} from 'vitest';
import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from '@/server/billing/applications/dto/billingCycle.dto';
import {buildTenantInvoice, formatThaiDate, formatThaiMonthYear, invoiceNumber, selectInvoicesToPrint} from './tenantInvoiceView';

// ใบแจ้งหนี้ผู้เช่า (พิมพ์ + รูปแชร์) — docs/feature/billing/tenant-print-invoice.md
const CYCLE = {cycleMonth: 11, cycleYear: 2026, dueDate: new Date('2026-12-10T00:00:00.000Z')};

const invoice = (overrides: Partial<IResponseInvoiceDetail> = {}): IResponseInvoiceDetail => ({
    id: 'inv-1',
    roomId: 'room-1',
    roomName: 'A101',
    baseRent: 3000,
    grandTotal: 5218,
    status: 'PUBLISHED',
    createdAt: new Date('2026-11-01T03:00:00.000Z'),
    meter: [
        {id: 'mr-w', type: 'WATER', previousMeter: 120, currentMeter: 130, unitPrice: 18, totalAmount: 180},
        {id: 'mr-e', type: 'ELECTRIC', previousMeter: 1000, currentMeter: 1412, unitPrice: 4.7048, totalAmount: 1938.38},
    ],
    invoiceItems: [
        {id: 'i-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
        {id: 'i-2', name: 'ค่าน้ำประปา', amount: 180, category: 'UTILITY', sourceId: 'mr-w', isActive: true},
        {id: 'i-3', name: 'ค่าไฟฟ้า', amount: 1938.38, category: 'UTILITY', sourceId: 'mr-e', isActive: true},
        {id: 'i-4', name: 'ค่าส่วนกลาง', amount: 100, category: 'COMMON_EXPENSE', isActive: true},
    ],
    slip: null,
    ...overrides,
});

describe('selectInvoicesToPrint — Rule A: never a draft, unpaid only by default', () => {
    const period = (invoices: IResponseInvoiceDetail[]): IResponseBillingCyclePeriod => ({id: 'c-1', totalAmount: 0, ...CYCLE, invoice: invoices});
    const rooms = [
        invoice({id: 'p', roomName: 'B201', status: 'PUBLISHED'}),
        invoice({id: 'd', roomName: 'A102', status: 'DRAFT'}),
        invoice({id: 'paid', roomName: 'A103', status: 'PAID'}),
        invoice({id: 'p2', roomName: 'A101', status: 'PUBLISHED'}),
        invoice({id: undefined, roomName: 'A104', status: undefined, invoiceItems: []}),
    ];

    it('prints only published unpaid invoices by default', () => {
        expect(selectInvoicesToPrint(period(rooms), {includePaid: false}).map((i) => i.id)).toEqual(['p2', 'p']);
    });

    it('adds paid invoices when "รวมที่ชำระแล้ว" is ticked', () => {
        expect(selectInvoicesToPrint(period(rooms), {includePaid: true}).map((i) => i.id)).toEqual(['p2', 'paid', 'p']);
    });

    it('never prints a draft, even with paid included', () => {
        const ids = selectInvoicesToPrint(period(rooms), {includePaid: true}).map((i) => i.id);
        expect(ids).not.toContain('d');
    });

    it('skips rooms without an invoice and sorts by room name', () => {
        const names = selectInvoicesToPrint(period(rooms), {includePaid: true}).map((i) => i.roomName);
        expect(names).toEqual(['A101', 'A103', 'B201']);
    });

    it('returns nothing when there is no cycle', () => {
        expect(selectInvoicesToPrint(null, {includePaid: true})).toEqual([]);
    });
});

describe('buildTenantInvoice — Rule C: the lines add up exactly to the payable amount', () => {
    it('adds a rounding line of grandTotal minus active items: 5,218.38 → -0.38', () => {
        const view = buildTenantInvoice(invoice(), CYCLE);
        expect(view.rounding).toBe(-0.38);
        expect(view.payable).toBe(5218);
    });

    // ยอดชำระปัดลงเสมอ → แถวปัดเศษติดลบหรือไม่มี ดู docs/fix/billing/floor-invoice-total.md Rule D
    it('rounds down a bill that used to round up: 4,222.58 → 4,222, rounding -0.58', () => {
        const view = buildTenantInvoice(invoice({
            grandTotal: 4222,
            invoiceItems: [
                {id: 'i-1', name: 'ค่าเช่าห้อง', amount: 3500, category: 'BASE_RENT', isActive: true},
                {id: 'i-2', name: 'ค่าไฟฟ้า', amount: 564.58, category: 'UTILITY', sourceId: 'mr-e', isActive: true},
                {id: 'i-3', name: 'ค่า Wi-Fi เสริม', amount: 358, category: 'SUBSCRIPTION', isActive: true},
                {id: 'i-4', name: 'ส่วนลดโปรโมชั่น', amount: -200, category: 'ADJUSTMENT', isActive: true},
            ],
        }), CYCLE);
        expect(view.rounding).toBe(-0.58);
        expect(view.payable).toBe(4222);
    });

    it('shows rounding -0.82 for a 6,543.82 bill paid as 6,543', () => {
        const view = buildTenantInvoice(invoice({
            grandTotal: 6543,
            invoiceItems: [
                {id: 'i-1', name: 'ค่าเช่าห้อง', amount: 5000, category: 'BASE_RENT', isActive: true},
                {id: 'i-2', name: 'ค่าไฟฟ้า', amount: 1543.82, category: 'UTILITY', sourceId: 'mr-e', isActive: true},
            ],
        }), CYCLE);
        expect(view.rounding).toBe(-0.82);
        expect(view.payable).toBe(6543);
    });

    it('has no rounding line when the items already sum to a whole baht', () => {
        const view = buildTenantInvoice(invoice({
            grandTotal: 3100,
            invoiceItems: [
                {id: 'i-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
                {id: 'i-4', name: 'ค่าส่วนกลาง', amount: 100, category: 'COMMON_EXPENSE', isActive: true},
            ],
        }), CYCLE);
        expect(view.rounding).toBe(0);
    });

    it('lists only active items', () => {
        const view = buildTenantInvoice(invoice({
            invoiceItems: [
                ...invoice().invoiceItems,
                {id: 'old', name: 'ค่าไฟฟ้า', amount: 1880, category: 'UTILITY', sourceId: 'mr-old', isActive: false},
            ],
        }), CYCLE);
        expect(view.items.map((item) => item.id)).toEqual(['i-1', 'i-2', 'i-3', 'i-4']);
        expect(view.rounding).toBe(-0.38);
    });
});

describe('buildTenantInvoice — Rule D: units × unit price = amount on each meter row', () => {
    it('meter rows carry units, unit price and amount of the reading the invoice charged: 412 × 4.7048 = 1,938.38', () => {
        const view = buildTenantInvoice(invoice(), CYCLE);
        expect(view.meterRows).toEqual([
            {type: 'WATER', previous: 120, current: 130, units: 10, unitPrice: 18, amount: 180},
            {type: 'ELECTRIC', previous: 1000, current: 1412, units: 412, unitPrice: 4.7048, amount: 1938.38},
        ]);
    });

    it('uses the reading the invoice charged (sourceId), not another reading of the room', () => {
        const view = buildTenantInvoice(invoice({
            meter: [
                {id: 'mr-other', type: 'ELECTRIC', previousMeter: 1000, currentMeter: 1400, unitPrice: 4.7048, totalAmount: 1881.92},
                ...invoice().meter,
            ],
        }), CYCLE);
        expect(view.meterRows.map((row) => row.current)).toEqual([130, 1412]);
    });
});

describe('Rule E — header details in Buddhist Era', () => {
    // เลขที่ใบแจ้งหนี้ใช้ปี พ.ศ. ให้ตรงกับวันที่บนใบ (docs/fix/billing/invoice-image-print-polish.md Rule G)
    it('Rule G: builds the invoice number with the Buddhist year: INV-256910-A102', () => {
        expect(invoiceNumber(2026, 10, 'A102')).toBe('INV-256910-A102');
        expect(invoiceNumber(2027, 1, 'B2')).toBe('INV-257001-B2');
    });

    it('shows the billing month and every date in Buddhist Era: พฤศจิกายน 2569, ชำระภายใน 10 ธ.ค. 2569', () => {
        expect(formatThaiMonthYear(11, 2026)).toBe('พฤศจิกายน 2569');
        expect(formatThaiDate(new Date('2026-12-10T00:00:00.000Z'))).toBe('10 ธ.ค. 2569');

        const view = buildTenantInvoice(invoice(), CYCLE);
        expect(view).toMatchObject({
            invoiceNumber: 'INV-256911-A101',
            roomName: 'A101',
            billingMonth: 'พฤศจิกายน 2569',
            dueDate: '10 ธ.ค. 2569',
            issueDate: '1 พ.ย. 2569',
        });
    });

    it('marks a paid invoice with the payment date of its slip', () => {
        const view = buildTenantInvoice(invoice({
            status: 'PAID',
            slip: {id: 's-1', slipUrl: 'https://x', amount: 5218, paymentDate: new Date('2026-12-05T05:00:00.000Z')},
        }), CYCLE);
        expect(view).toMatchObject({isPaid: true, paidAt: '5 ธ.ค. 2569'});
        expect(buildTenantInvoice(invoice(), CYCLE)).toMatchObject({isPaid: false, paidAt: null});
    });
});
