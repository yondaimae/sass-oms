// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {RoomActionsMenu} from './RoomActionsMenu';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

beforeEach(() => vi.clearAllMocks());

const baseProps = {
    onConfirmPayment: vi.fn(),
    onMarkPaidWithoutSlip: vi.fn(),
    onReplaceSlip: vi.fn(),
    onShare: vi.fn(),
    onEditInvoice: vi.fn(),
    onPrint: vi.fn(),
    onPublishInvoice: vi.fn(),
    onDeleteDraftInvoice: vi.fn(),
    canDeleteDraft: true,
};

// Rule F — แชร์/พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว บิลร่าง (และห้องที่ยังไม่มีบิล) ดูตัวอย่างได้อย่างเดียว
// ดู docs/fix/billing/rate-change-flow.md
describe('RoomActionsMenu — share and print', () => {
    it.each(['PUBLISHED', 'PAID'] as const)('Rule F: offers share and print for a %s bill', async (invoiceStatus) => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        expect(await screen.findByText('พิมพ์ใบแจ้งหนี้')).toBeInTheDocument();
        expect(screen.getByText('แชร์ใบแจ้งหนี้')).toBeInTheDocument();
        expect(screen.queryByText('ดูตัวอย่างบิล')).not.toBeInTheDocument();
    });

    it.each([null, 'DRAFT'] as const)('Rule F: offers only a preview when the bill is %s', async (invoiceStatus) => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText('ดูตัวอย่างบิล'));
        expect(baseProps.onShare).toHaveBeenCalledOnce();
        expect(screen.queryByText('พิมพ์ใบแจ้งหนี้')).not.toBeInTheDocument();
        expect(screen.queryByText('แชร์ใบแจ้งหนี้')).not.toBeInTheDocument();
    });

    it('calls onPrint (not onShare) when the print action is clicked', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="PUBLISHED"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText('พิมพ์ใบแจ้งหนี้'));
        expect(baseProps.onPrint).toHaveBeenCalledOnce();
        expect(baseProps.onShare).not.toHaveBeenCalled();
    });
});

describe('RoomActionsMenu — publish action (ดู docs/feature/billing/allow-publish-single-invoice.md)', () => {
    // Rule C
    it.each([null, 'PUBLISHED', 'PAID'] as const)(
        'does not render the publish action when invoiceStatus is %s',
        async (invoiceStatus) => {
            render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
            fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
            await screen.findAllByRole('menuitem');
            expect(screen.queryByText('เผยแพร่บิล')).not.toBeInTheDocument();
        },
    );

    it('renders the publish action only when invoiceStatus is DRAFT', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="DRAFT"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        expect(await screen.findByText('เผยแพร่บิล')).toBeInTheDocument();
    });

    // Rule D
    it('calls onPublishInvoice when the publish action is clicked', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="DRAFT"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText('เผยแพร่บิล'));
        expect(baseProps.onPublishInvoice).toHaveBeenCalledOnce();
    });
});

// ลบบิลร่างรายห้อง — docs/fix/billing/draft-bill-delete-and-recreate.md Rule B
describe('RoomActionsMenu — delete draft invoice action', () => {
    it.each([null, 'PUBLISHED', 'PAID'] as const)(
        'does not render the delete action when invoiceStatus is %s',
        async (invoiceStatus) => {
            render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
            fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
            await screen.findAllByRole('menuitem');
            expect(screen.queryByText('ลบบิลร่าง')).not.toBeInTheDocument();
        },
    );

    it('does not render the delete action without the delete_billing permission', async () => {
        render(<RoomActionsMenu {...baseProps} canDeleteDraft={false} invoiceStatus="DRAFT"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        await screen.findAllByRole('menuitem');
        expect(screen.queryByText('ลบบิลร่าง')).not.toBeInTheDocument();
    });

    it('calls onDeleteDraftInvoice when the delete action of a DRAFT invoice is clicked', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="DRAFT"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText('ลบบิลร่าง'));
        expect(baseProps.onDeleteDraftInvoice).toHaveBeenCalledOnce();
    });
});

// Rule E — บิลร่างที่ใช้ข้อมูลเก่าเผยแพร่ไม่ได้ (docs/fix/billing/rate-change-flow.md)
describe('RoomActionsMenu — stale draft', () => {
    it('Rule E: disables publish for a stale draft', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="DRAFT" isStale/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));

        const publish = await screen.findByRole('menuitem', {name: /เผยแพร่บิล/});
        expect(publish).toHaveAttribute('data-disabled');
        expect(publish).toHaveTextContent('ข้อมูลเก่า');
    });

    it('lets the owner publish an up-to-date draft', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="DRAFT"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));

        fireEvent.click(await screen.findByRole('menuitem', {name: /เผยแพร่บิล/}));
        expect(baseProps.onPublishInvoice).toHaveBeenCalledOnce();
    });
});

// ก่อนเผยแพร่แก้ที่ต้นทางแล้วสร้างบิลใหม่ หลังเผยแพร่แก้ที่บิล (server ปฏิเสธบิลร่างอีกชั้น)
// ดู docs/fix/billing/draft-removals-and-charge-month.md Rule A1
describe('RoomActionsMenu — edit invoice', () => {
    it('Rule A1: offers "แก้ไขบิล" on a published bill', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="PUBLISHED"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText('แก้ไขบิล'));
        expect(baseProps.onEditInvoice).toHaveBeenCalledOnce();
    });

    it.each([null, 'DRAFT', 'PAID'] as const)('Rule A1: does not offer "แก้ไขบิล" when the bill is %s', async (invoiceStatus) => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        await screen.findAllByRole('menuitem');
        expect(screen.queryByText('แก้ไขบิล')).not.toBeInTheDocument();
    });
});

// docs/fix/billing/confirm-payment-full-amount.md Rule F — ชำระรายห้องแบบไม่มีสลิป
describe('RoomActionsMenu — mark paid without a slip', () => {
    const label = 'ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)';

    it('Rule F: offers it for a published bill and calls onMarkPaidWithoutSlip', async () => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus="PUBLISHED"/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        fireEvent.click(await screen.findByText(label));
        expect(baseProps.onMarkPaidWithoutSlip).toHaveBeenCalledOnce();
        expect(baseProps.onConfirmPayment).not.toHaveBeenCalled();
    });

    it.each([null, 'DRAFT', 'PAID'] as const)('Rule F: does not offer it when the bill is %s', async (invoiceStatus) => {
        render(<RoomActionsMenu {...baseProps} invoiceStatus={invoiceStatus}/>);
        fireEvent.pointerDown(screen.getByRole('button', {name: /actions/i}));
        await screen.findAllByRole('menuitem');
        expect(screen.queryByText(label)).not.toBeInTheDocument();
    });
});
