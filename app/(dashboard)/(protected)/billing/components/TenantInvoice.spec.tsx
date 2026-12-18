// @vitest-environment jsdom
import {beforeAll, describe, expect, it, vi} from 'vitest';
import {render, screen, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';
import {TenantInvoice} from './TenantInvoice';
import {TenantInvoicePrintSheet} from './TenantInvoicePrintSheet';
import {TenantInvoiceView} from './tenantInvoiceView';
import {withPromptPayAmount} from '@/server/billing/domain/services/thaiQrPayload.service';

vi.mock('promptpay-qr', () => ({
    default: vi.fn((target: string, options: { amount?: number }) => `PAYLOAD:${target}:${options.amount ?? 'none'}`),
}));
vi.mock('qrcode.react', () => ({
    QRCodeSVG: ({value, className}: { value: string; className?: string }) => <svg data-testid="qr-svg" data-value={value} className={className}/>,
}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

// ใบแจ้งหนี้ผู้เช่า — docs/feature/billing/tenant-print-invoice.md
const workSpace = {name: 'หอพักสุขใจ', address: '99/9 ซอยพหลโยธิน 24', phone: '02-123-4567', mobile: '081-111-2222'};

const paymentMethods: IResponsePaymentMethod[] = [
    {id: 'pm-1', type: 'PROMPTPAY_QR', label: 'พร้อมเพย์เจ้าของหอ', promptPayId: '0812345678', isActive: true, sortOrder: 0},
    {id: 'pm-2', type: 'BANK_TRANSFER', label: 'บัญชีหอ', bankName: 'กสิกรไทย', accountNumber: '123-4-56789-0', accountName: 'นายสมชาย ใจดี', isActive: true, sortOrder: 1},
];

const view = (overrides: Partial<TenantInvoiceView> = {}): TenantInvoiceView => ({
    invoiceId: 'inv-1',
    invoiceNumber: 'INV-256911-A101',
    issueDate: '1 พ.ย. 2569',
    roomName: 'A101',
    billingMonth: 'พฤศจิกายน 2569',
    dueDate: '10 ธ.ค. 2569',
    meterRows: [
        {type: 'WATER', previous: 120, current: 130, units: 10, unitPrice: 18, amount: 180},
        {type: 'ELECTRIC', previous: 1000, current: 1412, units: 412, unitPrice: 4.7048, amount: 1938.38},
    ],
    items: [
        {id: 'i-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
        {id: 'i-2', name: 'ค่าน้ำประปา', amount: 180, category: 'UTILITY', sourceId: 'mr-w', isActive: true},
        {id: 'i-3', name: 'ค่าไฟฟ้า', amount: 1938.38, category: 'UTILITY', sourceId: 'mr-e', isActive: true},
        {id: 'i-4', name: 'ส่วนลด', amount: -100, category: 'ADJUSTMENT', isActive: true},
    ],
    rounding: -0.38,
    payable: 5018,
    isPaid: false,
    paidAt: null,
    ...overrides,
});

const VARIANTS = ['print', 'image'] as const;

describe.each(VARIANTS)('TenantInvoice (%s) — Rule E: header has what the tenant needs', (variant) => {
    it('shows dorm name, address, phone, room, invoice number and issue date, and no status label', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.getByText('หอพักสุขใจ')).toBeInTheDocument();
        expect(screen.getByText('99/9 ซอยพหลโยธิน 24')).toBeInTheDocument();
        expect(screen.getByText('โทร 02-123-4567')).toBeInTheDocument();
        expect(screen.getByText('A101')).toBeInTheDocument();
        expect(screen.getByText('INV-256911-A101')).toBeInTheDocument();
        expect(screen.getByText('1 พ.ย. 2569')).toBeInTheDocument();
        expect(screen.getByText('พฤศจิกายน 2569')).toBeInTheDocument();
        expect(screen.getByTestId('tenant-invoice-due')).toHaveTextContent('ชำระภายใน 10 ธ.ค. 2569');
        for (const status of ['PUBLISHED', 'ส่งบิลแล้ว', 'ร่าง']) {
            expect(screen.queryByText(status)).not.toBeInTheDocument();
        }
    });

    it('shows units, unit price as entered and amount on each meter row (412 × 4.7048 = 1,938.38)', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        const electric = screen.getByTestId('tenant-meter-ELECTRIC');
        for (const text of ['1,000', '1,412', '412', '4.7048', '1,938.38']) {
            expect(within(electric).getByText(text)).toBeInTheDocument();
        }
    });

    it('shows the rounding line above the payable amount', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.getByTestId('tenant-invoice-rounding')).toHaveTextContent('ปัดเศษ-0.38');
        expect(screen.getByTestId('tenant-invoice-total')).toHaveTextContent('ยอดที่ต้องชำระ5,018.00 บาท');
    });

    it('has no rounding line when it is zero', () => {
        render(<TenantInvoice view={view({rounding: 0})} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.queryByTestId('tenant-invoice-rounding')).not.toBeInTheDocument();
    });
});

describe.each(VARIANTS)('TenantInvoice (%s) — Rule B: a paid invoice cannot be paid again', (variant) => {
    // ดู docs/fix/billing/floor-invoice-total.md Rule D
    it('explains in the footer that the total is rounded down to whole baht', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.getByText(/ยอดรวมปัดลงเป็นจำนวนเต็มบาท/)).toBeInTheDocument();
    });

    it('shows the PromptPay QR with the payable amount and bank details on an unpaid invoice', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.getAllByTestId('qr-svg')[0]).toHaveAttribute('data-value', 'PAYLOAD:0812345678:5018');
        expect(screen.getByText('กสิกรไทย')).toBeInTheDocument();
        expect(screen.getByText('123-4-56789-0')).toBeInTheDocument();
        expect(screen.getByText('นายสมชาย ใจดี')).toBeInTheDocument();
        expect(screen.queryByText('ชำระแล้ว')).not.toBeInTheDocument();
    });

    it('shows a "ชำระแล้ว" stamp with the payment date and no QR or bank account on a paid invoice', () => {
        render(<TenantInvoice view={view({isPaid: true, paidAt: '5 ธ.ค. 2569'})} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        const stamp = screen.getByTestId('tenant-invoice-paid-stamp');
        expect(stamp).toHaveTextContent('ชำระแล้ว');
        expect(stamp).toHaveTextContent('เมื่อ 5 ธ.ค. 2569');
        expect(screen.queryByTestId('qr-svg')).not.toBeInTheDocument();
        expect(screen.queryByText('123-4-56789-0')).not.toBeInTheDocument();
        expect(screen.queryByText('0812345678')).not.toBeInTheDocument();
        expect(screen.getByTestId('tenant-invoice-total')).toHaveTextContent('ยอดบิล (ชำระแล้ว)');
    });
});

// ย้ายมาจาก InvoiceCapture/InvoicePrintSheet เดิม (ลบแล้ว) — พฤติกรรมเดิมที่ยังต้องคงไว้
describe('TenantInvoice — carried over from the old print/share templates', () => {
    it('shows the dorm logo when the workspace has one', () => {
        render(<TenantInvoice view={view()} workSpace={{...workSpace, logoUrl: 'https://cdn/logo.png'}} paymentMethods={paymentMethods} variant="image"/>);
        expect(screen.getByRole('img', {name: 'หอพักสุขใจ'})).toHaveAttribute('src', 'https://cdn/logo.png');
    });

    it('shows the bank QR payload as-is for a BANK_TRANSFER method', () => {
        const bank: IResponsePaymentMethod = {...paymentMethods[1], qrPayload: 'BANK-QR-PAYLOAD'};
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[bank]} variant="print"/>);
        expect(screen.getByTestId('qr-svg')).toHaveAttribute('data-value', 'BANK-QR-PAYLOAD');
    });

});

// K9-2 — ไม่มีช่องทางชำระเงินที่เปิดใช้: กล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" แทน QR (owner decision 2, docs/keen/k9-onboarding-skip-payment-plan.md)
describe.each(VARIANTS)('TenantInvoice (%s) — K9-2: no active payment method', (variant) => {
    const payOwnerBox = () => screen.getByTestId('tenant-pay-owner-box');

    it('Rule T1: tenant invoice without an active payment method shows the pay-the-owner box with dorm name and phone', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[]} variant={variant}/>);

        expect(payOwnerBox()).toHaveTextContent('ชำระเงินกับผู้ดูแลหอโดยตรง');
        expect(within(payOwnerBox()).getByText('หอพักสุขใจ')).toBeInTheDocument();
        // phone ก่อน mobile เหมือนหัวใบแจ้งหนี้
        expect(within(payOwnerBox()).getByText('โทร 02-123-4567')).toBeInTheDocument();
    });

    it('Rule T1: uses the mobile number when the dorm has no landline', () => {
        render(<TenantInvoice view={view()} workSpace={{...workSpace, phone: null}} paymentMethods={[]} variant={variant}/>);

        expect(within(payOwnerBox()).getByText('โทร 081-111-2222')).toBeInTheDocument();
    });

    it('Rule T2: tenant invoice without phone or mobile shows the box with the dorm name only', () => {
        render(<TenantInvoice view={view()} workSpace={{name: 'หอพักสุขใจ', phone: '', mobile: null}} paymentMethods={[]} variant={variant}/>);

        expect(payOwnerBox()).toHaveTextContent('ชำระเงินกับผู้ดูแลหอโดยตรง');
        expect(within(payOwnerBox()).getByText('หอพักสุขใจ')).toBeInTheDocument();
        expect(payOwnerBox()).not.toHaveTextContent('โทร');
    });

    it('Rule T3: tenant invoice never renders a QR when there is no payment method', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[]} variant={variant}/>);

        expect(screen.queryByTestId('qr-svg')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tenant-payment-option')).not.toBeInTheDocument();
    });

    it('Rule T4: tenant invoice never mentions setting up payment', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[]} variant={variant}/>);

        const text = screen.getByTestId('tenant-invoice').textContent ?? '';
        for (const ownerWord of ['ใส่ช่องทาง', 'ตั้งค่า', 'ยังไม่ได้ใส่']) {
            expect(text).not.toContain(ownerWord);
        }
    });

    it('Rule T5: tenant invoice with a payment method is unchanged (QR, no pay-the-owner box)', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={paymentMethods} variant={variant}/>);

        expect(screen.getAllByTestId('qr-svg').length).toBeGreaterThan(0);
        expect(screen.queryByTestId('tenant-pay-owner-box')).not.toBeInTheDocument();
    });

    it('keeps the "ชำระแล้ว" stamp, not the box, on a paid invoice', () => {
        render(<TenantInvoice view={view({isPaid: true, paidAt: '5 ธ.ค. 2569'})} workSpace={workSpace} paymentMethods={[]} variant={variant}/>);

        expect(screen.getByTestId('tenant-invoice-paid-stamp')).toBeInTheDocument();
        expect(screen.queryByTestId('tenant-pay-owner-box')).not.toBeInTheDocument();
    });
});

// K9-2 bug — รูปแชร์: ห้ามให้ browser ตัดบรรทัดในกล่อง (html-to-image แช่ความสูงจากจอ ข้อความที่ตัดใหม่ในรูปล้นกรอบ)
describe('TenantInvoice (image) — K9-2: pay-the-owner box lines never wrap by themselves', () => {
    const boxLines = () => Array.from(screen.getByTestId('tenant-pay-owner-box').querySelectorAll('p'));

    it.each([
        {label: 'without a phone', ws: {name: 'Test Skip', phone: null, mobile: null}},
        {label: 'with a phone', ws: {name: 'Test Skip', phone: '02-123-4567'}},
        {label: 'with a long name', ws: {name: 'หอพักสุขใจแมนชั่นรามคำแหงซอยสิบสองติดมหาวิทยาลัย', phone: '02-123-4567'}},
    ])('every line in the box is its own no-wrap line ($label)', ({ws}) => {
        render(<TenantInvoice view={view()} workSpace={ws} paymentMethods={[]} variant="image"/>);

        const box = screen.getByTestId('tenant-pay-owner-box');
        expect(box.className).not.toContain('whitespace-normal');
        expect(boxLines().length).toBeGreaterThan(1);
        for (const line of boxLines()) expect(line).toHaveClass('whitespace-nowrap');
    });

    it('keeps "Test Skip" on one line', () => {
        render(<TenantInvoice view={view()} workSpace={{name: 'Test Skip'}} paymentMethods={[]} variant="image"/>);

        expect(screen.getAllByTestId('tenant-pay-owner-name-line').map((el) => el.textContent)).toEqual(['Test Skip']);
    });

    it('splits a long name into several lines inside the box, keeping every character', () => {
        const name = 'หอพักสุขใจแมนชั่นรามคำแหงซอยสิบสองติดมหาวิทยาลัย';
        render(<TenantInvoice view={view()} workSpace={{name}} paymentMethods={[]} variant="image"/>);

        const lines = screen.getAllByTestId('tenant-pay-owner-name-line').map((el) => el.textContent);
        expect(lines.length).toBeGreaterThan(1);
        expect(lines.join('')).toBe(name);
    });

    it('leaves the print box as before: one name line that the printer may wrap', () => {
        render(<TenantInvoice view={view()} workSpace={{name: 'Test Skip'}} paymentMethods={[]} variant="print"/>);

        const box = screen.getByTestId('tenant-pay-owner-box');
        expect(box).toHaveClass('whitespace-normal');
        expect(within(box).getByText('Test Skip')).toBeInTheDocument();
        expect(screen.queryByTestId('tenant-pay-owner-name-line')).not.toBeInTheDocument();
    });
});

describe('TenantInvoicePrintSheet — K9-2 wiring', () => {
    it('prints the pay-the-owner box on every invoice when there is no payment method', () => {
        const invoices = ['A101', 'A102'].map((room) => view({invoiceId: room, roomName: room}));
        render(<TenantInvoicePrintSheet invoices={invoices} workSpace={workSpace} paymentMethods={[]}/>);

        expect(screen.getAllByTestId('tenant-pay-owner-box')).toHaveLength(2);
    });
});

describe('TenantInvoicePrintSheet — Rule F: two per A4, never split', () => {
    const many = (count: number) => Array.from({length: count}, (_, i) => ({
        id: `x-${i}`, name: `รายการ ${i}`, amount: 10, category: 'SPECIAL_CHARGE' as const, isActive: true,
    }));

    it('pairs invoices two per page with a dashed cut line between them', () => {
        const invoices = ['A101', 'A102', 'A103'].map((room) => view({invoiceId: room, roomName: room}));
        render(<TenantInvoicePrintSheet invoices={invoices} workSpace={workSpace} paymentMethods={paymentMethods}/>);

        const pages = screen.getAllByTestId('tenant-print-page');
        expect(pages).toHaveLength(2);
        expect(within(pages[0]).getAllByTestId('tenant-invoice')).toHaveLength(2);
        expect(within(pages[0]).getByTestId('tenant-cut-line')).toBeInTheDocument();
        expect(within(pages[1]).getAllByTestId('tenant-invoice')).toHaveLength(1);
        expect(within(pages[1]).queryByTestId('tenant-cut-line')).not.toBeInTheDocument();
    });

    it('gives an invoice with more than 10 items a full page of its own', () => {
        const invoices = [
            view({invoiceId: 'A101', roomName: 'A101'}),
            view({invoiceId: 'A102', roomName: 'A102', items: many(11)}),
            view({invoiceId: 'A103', roomName: 'A103'}),
        ];
        render(<TenantInvoicePrintSheet invoices={invoices} workSpace={workSpace} paymentMethods={paymentMethods}/>);

        const pages = screen.getAllByTestId('tenant-print-page');
        expect(pages.map((page) => within(page).getAllByTestId('tenant-invoice').length)).toEqual([1, 1, 1]);
        expect(within(pages[1]).getByText('A102')).toBeInTheDocument();
    });

    it('keeps an invoice with exactly 10 items in a half page', () => {
        const invoices = [view({invoiceId: 'A101', roomName: 'A101', items: many(10)}), view({invoiceId: 'A102', roomName: 'A102'})];
        render(<TenantInvoicePrintSheet invoices={invoices} workSpace={workSpace} paymentMethods={paymentMethods}/>);

        expect(screen.getAllByTestId('tenant-print-page')).toHaveLength(1);
    });
});

// QR 2 แบบ เลือกจ่ายทางเดียว + สีตอนพิมพ์ (docs/fix/billing/invoice-image-print-polish.md)
describe.each(VARIANTS)('TenantInvoice (%s) — payment options', (variant) => {
    // PromptPay credit transfer แบบ static (แบบเดียวกับ QR จากแอปธนาคาร) — ใส่ยอดได้
    const PROMPTPAY_BANK_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';
    const promptPay = paymentMethods[0];
    const bankWith = (qrPayload: string): IResponsePaymentMethod => ({...paymentMethods[1], qrPayload});
    const labels = () => screen.getAllByTestId('tenant-payment-label').map((el) => el.textContent);

    it('Rule D: labels the PromptPay QR "ยอดขึ้นอัตโนมัติ"', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[promptPay]} variant={variant}/>);
        expect(labels()).toEqual(['สแกนจ่ายพร้อมเพย์ ยอด 5,018.00 บาท (ยอดขึ้นอัตโนมัติ)']);
    });

    it('Rule D: labels a bank QR with the amount embedded "สแกนโอนเข้าบัญชีกสิกรไทย ยอด X บาท"', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[bankWith(PROMPTPAY_BANK_QR)]} variant={variant}/>);
        expect(labels()).toEqual(['สแกนโอนเข้าบัญชีกสิกรไทย ยอด 5,018.00 บาท']);
        expect(screen.getByTestId('qr-svg')).toHaveAttribute('data-value', withPromptPayAmount(PROMPTPAY_BANK_QR, 5018)!);
    });

    it('Rule D: asks the tenant to type the amount when the bank QR cannot carry it', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[bankWith('BANK-QR-PAYLOAD')]} variant={variant}/>);
        expect(labels()).toEqual(['สแกนโอนเข้าบัญชีกสิกรไทย กรุณาใส่ยอด 5,018.00 บาท']);
        expect(screen.getByTestId('qr-svg')).toHaveAttribute('data-value', 'BANK-QR-PAYLOAD');
    });

    it('Rule E: tells the tenant to pick one way when there are two payment methods', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[promptPay, bankWith(PROMPTPAY_BANK_QR)]} variant={variant}/>);
        expect(screen.getByText(/เลือกทางใดทางหนึ่ง/)).toBeInTheDocument();
        expect(screen.getAllByTestId('tenant-payment-option')).toHaveLength(2);
        expect(screen.getAllByText('หรือ')).toHaveLength(1);
    });

    it('Rule E: has no "or" divider with a single payment method', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[promptPay]} variant={variant}/>);
        expect(screen.queryByText('หรือ')).not.toBeInTheDocument();
        expect(screen.queryByText(/เลือกทางใดทางหนึ่ง/)).not.toBeInTheDocument();
    });

    it('Rule F: asks the printer to keep the logo circle and total band colours', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[promptPay]} variant={variant}/>);
        const root = screen.getByTestId('tenant-invoice');
        expect(root.className).toContain('[print-color-adjust:exact]');
        expect(root.className).toContain('[-webkit-print-color-adjust:exact]');
    });
});

// ใบพิมพ์ครึ่ง A4: QR 2 อันขนาดเต็มล้นคอลัมน์ ช่องทางที่สองถูกตัด (เห็นจากรูปตัวอย่าง) — ย่อ QR เมื่อมี 2 ช่องทาง
describe('TenantInvoice (print) — two payment options fit in half an A4', () => {
    const bank: IResponsePaymentMethod = {...paymentMethods[1], qrPayload: 'BANK-QR-PAYLOAD'};

    it('Rule E: shrinks both QRs in print when there are two options', () => {
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[paymentMethods[0], bank]} variant="print"/>);
        for (const qr of screen.getAllByTestId('qr-svg')) expect(qr.getAttribute('class')).toContain('size-[6.5em]');
    });

    it('keeps the full-size QR in print with a single option and in the share image', () => {
        const {unmount} = render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[paymentMethods[0]]} variant="print"/>);
        expect(screen.getByTestId('qr-svg').getAttribute('class')).toContain('size-[9.5em]');
        unmount();
        render(<TenantInvoice view={view()} workSpace={workSpace} paymentMethods={[paymentMethods[0], bank]} variant="image"/>);
        for (const qr of screen.getAllByTestId('qr-svg')) expect(qr.getAttribute('class')).toContain('size-[15em]');
    });
});
