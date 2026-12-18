// @vitest-environment jsdom
import {beforeAll, describe, it, expect, vi} from 'vitest';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {fireEvent, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {InvoicePreviewDialog} from './InvoicePreviewDialog';

const baseProps = {
    previewRoom: {roomId: 'room-1', roomNumber: 'A101'},
    preview: null,
    isPreviewLoading: false,
    shareImageStatus: 'ready' as const,
    saveImageUrl: null,
    cycleMonth: 1,
    cycleYear: 2026,
    meterRecords: [],
    utilitySettings: [],
    onClose: vi.fn(),
    onShare: vi.fn(),
    onRetryShareImage: vi.fn(),
    desktopShare: null,
    hasActivePaymentMethod: true,
};

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

// Rule D — dialog ดูบิลแสดงเดือนของหน้าแบบอ่านอย่างเดียว (docs/fix/billing/billing-report-and-setup-ux.md)
describe('InvoicePreviewDialog', () => {
    it('shows the billing month as a read-only label', () => {
        render(<InvoicePreviewDialog {...baseProps}/>);
        expect(screen.getByText('รอบบิล มกราคม 2026')).toBeInTheDocument();
    });

    it('has no month or year inputs', () => {
        render(<InvoicePreviewDialog {...baseProps}/>);
        expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('ปี')).not.toBeInTheDocument();
    });
});

// Rule G — ราคา/หน่วยบนบิลคือราคาที่คิดจริงของเลขมิเตอร์ ไม่ใช่อัตราวันนี้ (docs/fix/billing/rate-change-flow.md)
describe('InvoicePreviewDialog — unit price', () => {
    it('shows the unit price of the reading on the bill, not today\'s rate', () => {
        const preview = {mode: 'FINALIZED', invoice: {roomId: 'room-1', status: 'PUBLISHED', grandTotal: 80, items: [{id: 'item-2', name: 'ค่าน้ำ', amount: 80, category: 'UTILITY', sourceId: 'mr-1', isActive: true, reason: ''}]}} as never;
        render(<InvoicePreviewDialog {...baseProps} preview={preview} meterRecords={[{id: 'mr-1', roomId: 'room-1', type: 'WATER', prevReading: 10, currReading: 20, unitPrice: 8, totalAmount: 80, cycleMonth: 1, cycleYear: 2026, isActive: true}] as never} utilitySettings={[{id: 'us-2', type: 'WATER', unitPrice: 7, isActive: true}] as never}/>);

        expect(screen.getByText('8.00 บาท')).toBeInTheDocument();
        expect(screen.queryByText('7.00 บาท')).not.toBeInTheDocument();
    });
});

// Rule F — dialog ดูบิลยังเปิดดูบิลร่างได้ แต่แชร์ได้เฉพาะบิลที่เผยแพร่แล้ว (docs/fix/billing/rate-change-flow.md)
describe('InvoicePreviewDialog — sharing', () => {
    const previewOf = (status: 'DRAFT' | 'PUBLISHED' | 'PAID' | undefined) => ({
        mode: status ? 'FINALIZED' : 'LIVE_PREVIEW',
        invoice: {roomId: 'room-1', status, grandTotal: 3000, items: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: ''}]},
    }) as never;

    it.each(['PUBLISHED', 'PAID'] as const)('Rule F: offers sharing for a %s bill', (status) => {
        render(<InvoicePreviewDialog {...baseProps} preview={previewOf(status)}/>);
        expect(screen.getByRole('button', {name: /แชร์ใบแจ้งหนี้/})).toBeInTheDocument();
    });

    it.each(['DRAFT', undefined] as const)('Rule F: still lets the owner preview a %s bill but not share it', (status) => {
        render(<InvoicePreviewDialog {...baseProps} preview={previewOf(status)}/>);
        expect(screen.getAllByText('ค่าเช่าห้อง').length).toBeGreaterThan(0);
        expect(screen.queryByRole('button', {name: /แชร์ใบแจ้งหนี้/})).not.toBeInTheDocument();
        expect(screen.getByText(/แชร์ได้หลังเผยแพร่บิล/)).toBeInTheDocument();
    });
});

// ราคา/หน่วยแสดงตามที่กรอก 2-4 ตำแหน่ง ผู้เช่าคูณแล้วตรงยอด (docs/fix/billing/unit-price-four-decimals.md)
describe('InvoicePreviewDialog — unit price decimals', () => {
    it('shows a 4-decimal unit price as entered (4.7048), not rounded to 4.70', () => {
        const preview = {mode: 'FINALIZED', invoice: {roomId: 'room-1', status: 'PUBLISHED', grandTotal: 1938, items: [{id: 'item-2', name: 'ค่าไฟฟ้า', amount: 1938.38, category: 'UTILITY', sourceId: 'mr-1', isActive: true, reason: ''}]}} as never;
        render(<InvoicePreviewDialog {...baseProps} preview={preview} meterRecords={[{id: 'mr-1', roomId: 'room-1', type: 'ELECTRIC', prevReading: 0, currReading: 412, unitPrice: 4.7048, totalAmount: 1938.38, cycleMonth: 1, cycleYear: 2026, isActive: true}] as never} utilitySettings={[] as never}/>);

        expect(screen.getByText('4.7048 บาท')).toBeInTheDocument();
        expect(screen.queryByText('4.70 บาท')).not.toBeInTheDocument();
    });
});

// แชร์บิลบนมือถือ — รูปเตรียมตอนเปิด dialog และไม่ fallback เป็นข้อความ (docs/fix/billing/share-invoice-image-mobile.md)
describe('InvoicePreviewDialog — share image', () => {
    const published = {
        mode: 'FINALIZED',
        invoice: {roomId: 'room-1', status: 'PUBLISHED', grandTotal: 3000, items: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: ''}]},
    } as never;

    it('Rule A: disables the share button while the image is being prepared', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={published} shareImageStatus="preparing"/>);
        expect(screen.getByRole('button', {name: /กำลังเตรียมรูป/})).toBeDisabled();
    });

    it('enables sharing once the image is ready', () => {
        const onShare = vi.fn();
        render(<InvoicePreviewDialog {...baseProps} preview={published} onShare={onShare}/>);
        fireEvent.click(screen.getByRole('button', {name: /แชร์ใบแจ้งหนี้/}));
        expect(onShare).toHaveBeenCalled();
    });

    it('offers a retry when the image could not be built', () => {
        const onRetryShareImage = vi.fn();
        render(<InvoicePreviewDialog {...baseProps} preview={published} shareImageStatus="error" onRetryShareImage={onRetryShareImage}/>);
        fireEvent.click(screen.getByRole('button', {name: /ลองใหม่/}));
        expect(onRetryShareImage).toHaveBeenCalled();
    });

    it('Rule D: shows the image with a long-press hint and no direct download', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={published} saveImageUrl="data:image/png;base64,AAAA"/>);
        expect(screen.getByRole('img', {name: /ใบแจ้งหนี้ห้อง A101/})).toHaveAttribute('src', 'data:image/png;base64,AAAA');
        expect(screen.getByText('กดค้างเพื่อบันทึกรูป')).toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.queryByText(/ดาวน์โหลด/)).not.toBeInTheDocument();
    });
});

// แชร์บน PC — docs/fix/billing/share-invoice-image-mobile.md (ส่วนเพิ่ม)
describe('InvoicePreviewDialog — desktop share', () => {
    const published = {
        mode: 'FINALIZED',
        invoice: {roomId: 'room-1', status: 'PUBLISHED', grandTotal: 3000, items: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: ''}]},
    } as never;
    const desktop = (overrides = {}) => ({pasteShortcut: 'Ctrl+V', isCopyFailed: false, onCopy: vi.fn(), onDownload: vi.fn(), ...overrides});

    it('Rule H: shows copy and download instead of the share button on a mouse device', () => {
        const share = desktop();
        render(<InvoicePreviewDialog {...baseProps} preview={published} desktopShare={share}/>);
        expect(screen.queryByRole('button', {name: /แชร์ใบแจ้งหนี้/})).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'คัดลอกรูป'}));
        fireEvent.click(screen.getByRole('button', {name: 'ดาวน์โหลดรูป'}));
        expect(share.onCopy).toHaveBeenCalled();
        expect(share.onDownload).toHaveBeenCalled();
    });

    it('Rule J: tells the owner to paste into LINE with the platform shortcut', () => {
        const {rerender} = render(<InvoicePreviewDialog {...baseProps} preview={published} desktopShare={desktop()}/>);
        expect(screen.getByText('คัดลอกแล้วไปวางในแชท LINE ด้วย Ctrl+V')).toBeInTheDocument();
        rerender(<InvoicePreviewDialog {...baseProps} preview={published} desktopShare={desktop({pasteShortcut: '⌘+V'})}/>);
        expect(screen.getByText('คัดลอกแล้วไปวางในแชท LINE ด้วย ⌘+V')).toBeInTheDocument();
    });

    it('Rule K: shows a Thai message and keeps download when copying fails', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={published} desktopShare={desktop({isCopyFailed: true})}/>);
        expect(screen.getByRole('alert')).toHaveTextContent('คัดลอกรูปไม่ได้ในเบราว์เซอร์นี้');
        expect(screen.getByRole('button', {name: 'ดาวน์โหลดรูป'})).toBeEnabled();
    });

    it('disables copy and download while the image is being prepared', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={published} shareImageStatus="preparing" desktopShare={desktop()}/>);
        expect(screen.getByRole('button', {name: /กำลังเตรียมรูป/})).toBeDisabled();
        expect(screen.getByRole('button', {name: 'ดาวน์โหลดรูป'})).toBeDisabled();
    });

    it('Rule M: keeps the single share button on a touch device', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={published}/>);
        expect(screen.getByRole('button', {name: /แชร์ใบแจ้งหนี้/})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'คัดลอกรูป'})).not.toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'ดาวน์โหลดรูป'})).not.toBeInTheDocument();
    });
});

// K9-2 — ฝั่งเจ้าของ: ยังไม่มีช่องทางชำระเงินที่เปิดใช้ → กล่องเส้นประ + ลิงก์ไปใส่ (owner decision 3, docs/keen/k9-onboarding-skip-payment-plan.md)
describe('InvoicePreviewDialog — K9-2 payment placeholder', () => {
    const previewOf = (mode: 'FINALIZED' | 'LIVE_PREVIEW') => ({
        mode,
        invoice: {roomId: 'room-1', status: mode === 'FINALIZED' ? 'PUBLISHED' : undefined, grandTotal: 3000, items: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: ''}]},
    }) as never;

    it.each(['FINALIZED', 'LIVE_PREVIEW'] as const)('Rule O1: owner bill view (%s) shows the dashed placeholder and settings link when no active method', (mode) => {
        render(<InvoicePreviewDialog {...baseProps} preview={previewOf(mode)} hasActivePaymentMethod={false}/>);

        const placeholder = screen.getByTestId('owner-payment-placeholder');
        expect(placeholder).toHaveTextContent('ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้');
        expect(placeholder).toHaveClass('border-dashed');
        expect(screen.getByRole('link', {name: 'ใส่ช่องทางชำระเงิน'})).toHaveAttribute('href', '/settings/payment-methods');
    });

    it('Rule O2: owner bill view shows no placeholder when an active method exists', () => {
        render(<InvoicePreviewDialog {...baseProps} preview={previewOf('FINALIZED')} hasActivePaymentMethod={true}/>);

        expect(screen.queryByTestId('owner-payment-placeholder')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', {name: 'ใส่ช่องทางชำระเงิน'})).not.toBeInTheDocument();
    });

    it('shows no placeholder while the bill is still loading', () => {
        render(<InvoicePreviewDialog {...baseProps} isPreviewLoading hasActivePaymentMethod={false}/>);

        expect(screen.queryByTestId('owner-payment-placeholder')).not.toBeInTheDocument();
    });
});
