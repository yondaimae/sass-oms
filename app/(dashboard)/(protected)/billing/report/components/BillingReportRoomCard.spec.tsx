// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, within, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import {Accordion} from '@/components/ui/accordion';
import {BillingReportRoomCard} from './BillingReportRoomCard';
import {IResponseInvoiceDetail} from '@/server/billing/applications/dto/billingCycle.dto';
import {REASON_INITIAL, REASON_CORRECTION, REASON_ADDED, REASON_WAIVED} from '@/server/billing/domain/constants/auditReason.constant';

const makeInvoice = (overrides: Partial<IResponseInvoiceDetail> = {}): IResponseInvoiceDetail => ({
    id: 'inv-1',
    roomId: 'room-1',
    roomName: 'A101',
    baseRent: 3000,
    grandTotal: 3560,
    status: 'PUBLISHED',
    meter: [
        {type: 'WATER', previousMeter: 10, currentMeter: 18, unitPrice: 20, totalAmount: 160},
        {type: 'ELECTRIC', previousMeter: 200, currentMeter: 250, unitPrice: 10, totalAmount: 500},
    ],
    invoiceItems: [
        {id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: REASON_INITIAL},
        {id: 'item-2', name: 'ค่าน้ำประปา', amount: 160, category: 'UTILITY', isActive: true, reason: REASON_INITIAL},
        // item-3 superseded by item-4 (correction chain) — must stay hidden
        {id: 'item-3', name: 'ค่าไฟฟ้า (เก่า)', amount: 999, category: 'UTILITY', isActive: false, reason: REASON_CORRECTION, referenceId: null},
        {id: 'item-4', name: 'ค่าไฟฟ้า', amount: 500, category: 'UTILITY', isActive: true, reason: REASON_CORRECTION, referenceId: 'item-3'},
        {id: 'item-5', name: 'ส่วนลดพนักงาน', amount: -100, category: 'ADJUSTMENT', isActive: true, reason: REASON_INITIAL},
        // item-6 terminally removed (waived) — nothing references it, must still be shown
        {id: 'item-6', name: 'ค่าทำกุญแจหาย', amount: 300, category: 'SPECIAL_CHARGE', isActive: false, reason: REASON_WAIVED, referenceId: null},
        // item-7 newly added mid-cycle (op: create), no predecessor
        {id: 'item-7', name: 'ค่าคีย์การ์ด', amount: 200, category: 'SPECIAL_CHARGE', isActive: true, reason: REASON_ADDED, referenceId: null},
    ],
    ...overrides,
});

// AccordionItem needs an Accordion ancestor to work — mirrors how page.tsx wraps the list
const renderCard = (invoice: IResponseInvoiceDetail) =>
    render(
        <Accordion type="multiple">
            <BillingReportRoomCard invoice={invoice}/>
        </Accordion>,
    );

const expandCard = () => fireEvent.click(screen.getByRole('button', {name: /^ห้อง A101/}));

// release v0.10.0 ข้อ 7 (AL-33) — docs/fix/billing/past-month-rooms-with-bills.md
describe('BillingReportRoomCard — rooms no longer occupied', () => {
    it.each([
        ['VACANT', 'ห้องว่างแล้ว (ผู้เช่าย้ายออก)'],
        ['DELETED', 'ห้องถูกลบแล้ว'],
    ] as const)('Rule E: labels a %s room "%s"', (roomState, label) => {
        renderCard(makeInvoice({roomState}));
        expect(screen.getByText(label)).toBeInTheDocument();
    });

    it('Rule E: an occupied room has no room-state label', () => {
        renderCard(makeInvoice());
        expect(screen.queryByText(/ห้องว่างแล้ว|ห้องถูกลบแล้ว/)).not.toBeInTheDocument();
    });
});

// ป้ายสถานะภาษาไทย + ไอคอนไฟสำหรับค่าไฟฟ้า — docs/feature/billing/tenant-print-invoice.md
describe('BillingReportRoomCard — labels and icons', () => {
    it.each([
        ['PUBLISHED', 'ส่งบิลแล้ว'],
        ['PAID', 'ชำระแล้ว'],
        ['DRAFT', 'ร่าง'],
    ] as const)('shows %s as the Thai label "%s"', (status, label) => {
        renderCard(makeInvoice({status}));
        expect(screen.getByText(label)).toBeInTheDocument();
        expect(screen.queryByText(status)).not.toBeInTheDocument();
    });

    it('uses an electricity icon for ค่าไฟฟ้า and a water icon for ค่าน้ำประปา', () => {
        renderCard(makeInvoice());
        expandCard();
        const iconOf = (name: string) => screen.getByText(name).parentElement!.querySelector('svg');
        expect(iconOf('ค่าไฟฟ้า')).toHaveClass('lucide-zap');
        expect(iconOf('ค่าน้ำประปา')).toHaveClass('lucide-droplets');
    });
});

describe('BillingReportRoomCard', () => {
    it('renders collapsed by default — room name, status, and total visible, but item details are not in the DOM yet', () => {
        renderCard(makeInvoice());
        expect(screen.getByText('ห้อง A101')).toBeInTheDocument();
        expect(screen.getByText('ส่งบิลแล้ว')).toBeInTheDocument();
        expect(screen.getByText('3,560.00 บาท')).toBeInTheDocument();
        expect(screen.queryByTestId('room-card-items')).not.toBeInTheDocument();
    });

    it('expands to reveal item details when the header is clicked', () => {
        renderCard(makeInvoice());
        expandCard();
        expect(screen.getByTestId('room-card-items')).toBeInTheDocument();
    });

    it('hides an invoiceItem that has been superseded by a newer active item (no duplicate row)', () => {
        renderCard(makeInvoice());
        expandCard();
        const items = screen.getByTestId('room-card-items');
        expect(within(items).getByText('ค่าเช่าห้อง')).toBeInTheDocument();
        expect(within(items).getByText('ค่าไฟฟ้า')).toBeInTheDocument();
        expect(within(items).queryByText('ค่าไฟฟ้า (เก่า)')).not.toBeInTheDocument();
        expect(within(items).queryByText('999.00 บาท')).not.toBeInTheDocument();
    });

    it('shows a revised item\'s reason on its own sub-line (not inline with the name), colored by reason type', () => {
        renderCard(makeInvoice());
        expandCard();
        const reasonLine = screen.getByTestId('item-reason-item-4');
        expect(within(reasonLine).getByText('แก้ไขข้อมูล')).toBeInTheDocument();
        // the item name itself must be a separate element from the reason sub-line (no overlap)
        const itemName = screen.getByText('ค่าไฟฟ้า');
        expect(reasonLine).not.toContainElement(itemName);
        expect(itemName).not.toContainElement(reasonLine);
    });

    it('uses a distinct color/icon for an added item vs a corrected item', () => {
        renderCard(makeInvoice());
        expandCard();
        const correctionLine = screen.getByTestId('item-reason-item-4');
        const addedLine = screen.getByTestId('item-reason-item-7');
        expect(within(correctionLine).getByText('แก้ไขข้อมูล')).toBeInTheDocument();
        expect(within(addedLine).getByText('เพิ่มรายการผ่านการแก้ไขบิล')).toBeInTheDocument();
        // different color classes between the two reason types
        const correctionBadge = within(correctionLine).getByText('แก้ไขข้อมูล');
        const addedBadge = within(addedLine).getByText('เพิ่มรายการผ่านการแก้ไขบิล');
        expect(correctionBadge.className).not.toBe(addedBadge.className);
    });

    it('shows a terminally removed item inline (badge next to name) with the amount struck through but the name itself intact', () => {
        renderCard(makeInvoice());
        expandCard();
        const items = screen.getByTestId('room-card-items');
        const removedName = within(items).getByText('ค่าทำกุญแจหาย');
        expect(removedName.className).not.toContain('line-through');
        expect(within(items).getByText(REASON_WAIVED)).toBeInTheDocument();
        const removedAmount = within(items).getByText('300.00 บาท');
        expect(removedAmount.className).toContain('line-through');
    });

    it('does not show a reason badge/sub-line for a normal item with the default (initial) reason', () => {
        renderCard(makeInvoice());
        expandCard();
        const items = screen.getByTestId('room-card-items');
        expect(within(items).queryByText(REASON_INITIAL)).not.toBeInTheDocument();
        expect(screen.queryByTestId('item-reason-item-1')).not.toBeInTheDocument();
    });

    it('shows negative-amount items (discounts/adjustments) with a minus sign', () => {
        renderCard(makeInvoice());
        expandCard();
        const items = screen.getByTestId('room-card-items');
        expect(within(items).getByText('-100.00 บาท')).toBeInTheDocument();
    });

    it('renders a meter grid row per meter reading when meter data exists', () => {
        renderCard(makeInvoice());
        expandCard();
        const meterGrid = screen.getByTestId('room-card-meter');
        expect(within(meterGrid).getByText('ครั้งก่อน')).toBeInTheDocument();
        expect(within(meterGrid).getByText('ปัจจุบัน')).toBeInTheDocument();
        expect(within(meterGrid).getByText('หน่วย')).toBeInTheDocument();
    });

    it('does not render a meter grid when there is no meter data', () => {
        renderCard(makeInvoice({meter: []}));
        expandCard();
        expect(screen.queryByTestId('room-card-meter')).not.toBeInTheDocument();
    });

    it('shows the room subtotal as invoice.grandTotal in both the collapsed header and the expanded footer', () => {
        renderCard(makeInvoice());
        expect(screen.getAllByText('3,560.00 บาท')).toHaveLength(1); // collapsed: only header
        expandCard();
        expect(screen.getAllByText('3,560.00 บาท')).toHaveLength(2); // expanded: header + footer
    });

    describe('per-room print', () => {
        // Rule F — พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว (docs/fix/billing/rate-change-flow.md)
        it('Rule F: has no print button for a draft bill', () => {
            renderCard(makeInvoice({status: 'DRAFT'}));
            expect(screen.queryByRole('button', {name: /พิมพ์ห้อง A101/})).not.toBeInTheDocument();
        });

        it('Rule F: keeps the print button for a paid bill', () => {
            renderCard(makeInvoice({status: 'PAID'}));
            expect(screen.getByRole('button', {name: /พิมพ์ห้อง A101/})).toBeInTheDocument();
        });

        it('renders a print button per room, separate from the accordion trigger', () => {
            renderCard(makeInvoice());
            expect(screen.getByRole('button', {name: /พิมพ์ห้อง A101/})).toBeInTheDocument();
        });

        it('calls onPrintRoom with the invoice id when the print button is clicked, without toggling the accordion open state itself', () => {
            const onPrintRoom = vi.fn();
            render(
                <Accordion type="multiple">
                    <BillingReportRoomCard invoice={makeInvoice()} onPrintRoom={onPrintRoom}/>
                </Accordion>,
            );

            fireEvent.click(screen.getByRole('button', {name: /พิมพ์ห้อง A101/}));

            expect(onPrintRoom).toHaveBeenCalledWith('inv-1');
            // the print button itself must not expand the accordion — page.tsx decides that via isHiddenForPrint/openRooms
            expect(screen.queryByTestId('room-card-items')).not.toBeInTheDocument();
        });

        it('does not throw when the print button is clicked and onPrintRoom is not provided', () => {
            renderCard(makeInvoice());
            expect(() => fireEvent.click(screen.getByRole('button', {name: /พิมพ์ห้อง A101/}))).not.toThrow();
        });

        it('applies print:hidden to the whole card when isHiddenForPrint is true', () => {
            render(
                <Accordion type="multiple">
                    <BillingReportRoomCard invoice={makeInvoice()} isHiddenForPrint/>
                </Accordion>,
            );
            expect(screen.getByTestId('room-card').className).toContain('print:hidden');
        });

        it('does not apply print:hidden when isHiddenForPrint is false or omitted', () => {
            renderCard(makeInvoice());
            expect(screen.getByTestId('room-card').className).not.toContain('print:hidden');
        });
    });

    describe('payment slip thumbnail (docs/fix/billing/report-missing-payment-slip.md)', () => {
        const slip = {
            id: 'slip-1',
            slipUrl: 'https://signed.example/invoice-1.png',
            amount: 3560,
            paymentDate: new Date('2026-09-01'),
            note: 'โอนผ่านพร้อมเพย์',
        };

        it('renders a slip thumbnail when invoice.slip is present', () => {
            renderCard(makeInvoice({slip}));
            expandCard();
            expect(screen.getByTestId('slip-thumbnail')).toBeInTheDocument();
        });

        it('does not render a slip thumbnail when invoice.slip is null (invoice exists but not paid yet)', () => {
            renderCard(makeInvoice({slip: null}));
            expandCard();
            expect(screen.queryByTestId('slip-thumbnail')).not.toBeInTheDocument();
        });

        it('does not render a slip thumbnail when invoice.slip is undefined (unbilled room)', () => {
            renderCard(makeInvoice({slip: undefined}));
            expandCard();
            expect(screen.queryByTestId('slip-thumbnail')).not.toBeInTheDocument();
        });

        // Rule K/L (docs/fix/billing/report-slip-print-and-csv-export.md) — the previous fix accidentally
        // hid the slip from print/PDF (window.print() reuses this same DOM); it must show up when printed,
        // and larger than the on-screen thumbnail so amounts on the slip are actually legible on paper
        it('does not hide the slip thumbnail from print (no print:hidden on its wrapper)', () => {
            renderCard(makeInvoice({slip}));
            expandCard();
            const thumbnail = screen.getByTestId('slip-thumbnail');
            expect(thumbnail.parentElement?.className).not.toContain('print:hidden');
        });

        it('uses a larger print-specific size for the thumbnail than the on-screen size', () => {
            renderCard(makeInvoice({slip}));
            expandCard();
            const thumbnail = screen.getByTestId('slip-thumbnail');
            expect(thumbnail.className).toContain('h-16 w-16'); // on-screen size unchanged
            expect(thumbnail.className).toContain('print:h-40 print:w-40'); // larger on paper
        });

        it('does not show the full-size dialog before the thumbnail is clicked', () => {
            renderCard(makeInvoice({slip}));
            expandCard();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('opens a dialog with the full-size slip image and payment details when the thumbnail is clicked', () => {
            renderCard(makeInvoice({slip}));
            expandCard();
            fireEvent.click(screen.getByTestId('slip-thumbnail'));

            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText(/3,560\.00 บาท/)).toBeInTheDocument();
            expect(within(dialog).getByText(/โอนผ่านพร้อมเพย์/)).toBeInTheDocument();
        });
    });

    describe('end-of-room print divider', () => {
        // เดิมใช้ <hr> แยกเป็น sibling ระหว่างห้อง — ใช้ class ที่ตั้งแค่สี (print:border-slate-300) ไม่ได้ตั้ง
        // border-style/width จริง ทำให้เส้นไม่ขึ้นเลยตอนพิมพ์ และเสี่ยงหลุดไปอยู่บนหน้าถัดไปได้ถ้าเกิด page break
        // พอดีตรงกลาง — ย้ายมาเป็น border-bottom ของการ์ดห้องนั้นเองแทน เพื่อให้ติดอยู่กับท้ายห้องนั้นเสมอ ไม่ว่า
        // page break จะตกตรงไหน (ใช้ border utility ที่ตั้ง style+width+color ครบ ไม่ใช่แค่สี)
        it('applies a real bottom-border divider (width+style, not just color) when showPrintDivider is true', () => {
            render(
                <Accordion type="multiple">
                    <BillingReportRoomCard invoice={makeInvoice()} showPrintDivider/>
                </Accordion>,
            );
            const card = screen.getByTestId('room-card');
            expect(card.className).toContain('print:border-b-2');
        });

        it('does not apply the divider border when showPrintDivider is false or omitted', () => {
            renderCard(makeInvoice());
            expect(screen.getByTestId('room-card').className).not.toContain('print:border-b-2');
        });
    });
});
