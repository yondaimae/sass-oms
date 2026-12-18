// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, beforeEach, afterEach} from 'vitest';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {invoicePublishAction} from '@/server/billing/infrastructure/actions/invoicePublish.action';
import {BillingPageClient, BillingPageClientProps} from './BillingPageClient';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';
import {billingCycleAction} from '@/server/billing/infrastructure/actions/billingCycle.action';
import {billingCyclePeriodPreviewAction} from '@/server/billing/infrastructure/actions/billingCyclePeriodPreview.action';
import {billingStaticDataReadAction} from '@/server/billing/infrastructure/actions/billingStaticDataRead.action';
import {RoomSubscriptionCommand} from '@/server/billing/applications/dto/roomSubscription.dto';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';
import {billingCycleStaleDraftReadAction} from '@/server/billing/infrastructure/actions/billingCycleStaleDraftRead.action';
import {invoiceStaleDraftRecreateAction} from '@/server/billing/infrastructure/actions/invoiceStaleDraftRecreate.action';
import {invoicePreviewAction} from '@/server/billing/infrastructure/actions/invoicePreview.action';
import {invoiceMarkPaidAction} from '@/server/billing/infrastructure/actions/invoiceMarkPaid.action';
import {IResponseInvoiceDetail} from '@/server/billing/applications/dto/billingCycle.dto';
import {buildInvoiceShareImage, InvoiceShareImage} from './invoiceShareImage';
import {useShareEnvironment} from './useShareEnvironment';
import {toast} from 'sonner';

vi.mock('@/server/billing/infrastructure/actions/billingCycle.action', () => ({
    billingCycleAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingCyclePeriodPreview.action', () => ({
    billingCyclePeriodPreviewAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceDelete.action', () => ({
    invoiceDeleteAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingCycleDelete.action', () => ({
    billingCycleDeleteAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingCyclePublish.action', () => ({
    billingCyclePublishAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingCycleMarkPaid.action', () => ({
    billingCycleMarkPaidAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceBatchCreate.action', () => ({
    invoiceBatchCreateAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoicePreview.action', () => ({
    invoicePreviewAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoicePublish.action', () => ({
    invoicePublishAction: vi.fn(),
}));
vi.mock('@/server/meter/infrastructure/actions/meterRecordList.action', () => ({
    meterRecordListAction: vi.fn(),
}));
// action ที่ import โดย dialog ลูก (ConfirmPaymentDialog, ReplaceSlipDialog, EditInvoiceDialog) — dialog เหล่านี้
// ไม่ได้เปิดในเทสนี้ แต่ static import ของ BillingPageClient ดึง module graph มาทั้งหมด ต้อง mock ทุกตัวที่มี
// `import "server-only"` ทางอ้อม (ผ่าน getAuthorizedActionContext) มิเช่นนั้น Vite resolve "server-only" ไม่เจอ
// (ไม่ได้ติดตั้งจริงใน node_modules เพราะเป็น transitive dep ของ next ที่ pnpm ไม่ hoist ให้)
vi.mock('@/server/storage/infrastructure/actions/storageUpload.action', () => ({
    storageUploadAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/slipCreate.action', () => ({
    slipCreateAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceConfirmPayment.action', () => ({
    invoiceConfirmPaymentAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceMarkPaid.action', () => ({
    invoiceMarkPaidAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/roomSubscriptionGroupOptions.action', () => ({
    roomSubscriptionGroupOptionsAction: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceItemRevise.action', () => ({
    invoiceItemReviseAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/slipList.action', () => ({
    slipListAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/slipUpdate.action', () => ({
    slipUpdateAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingStaticDataRead.action', () => ({
    billingStaticDataReadAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/billingCycleStaleDraftRead.action', () => ({
    billingCycleStaleDraftReadAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/invoiceStaleDraftRecreate.action', () => ({
    invoiceStaleDraftRecreateAction: vi.fn(),
}));
// สร้างรูปจริงต้องใช้ canvas ที่ jsdom ไม่มี — mock เฉพาะตัวสร้างรูป ส่วน startFileShare ใช้ของจริง
vi.mock('./invoiceShareImage', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./invoiceShareImage')>()),
    buildInvoiceShareImage: vi.fn(),
}));
// PC/มือถือแยกด้วย (pointer: fine) — ค่าเริ่มต้นเป็นมือถือ เทส PC ตั้งเอง
vi.mock('./useShareEnvironment', () => ({useShareEnvironment: vi.fn(() => ({isDesktop: false, isMac: false}))}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), warning: vi.fn()})}));
vi.mock('qrcode.react', () => ({
    QRCodeSVG: ({value}: { value: string }) => <svg data-testid="qr-svg" data-value={value}/>,
}));
// เมนู Radix เปิดด้วย pointer event ที่ jsdom ไม่รองรับครบ — แสดงรายการตรงๆ (pattern เดียวกับ settings/special-charge/page.spec.tsx)
vi.mock('@/components/ui/dropdown-menu', () => ({
    DropdownMenu: ({children}: { children: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuTrigger: ({children}: { children: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuContent: ({children}: { children: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({children, onClick, disabled}: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) => (
        <button role="menuitem" onClick={onClick} disabled={disabled}>{children}</button>
    ),
}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const renderWithProvider = (ui: React.ReactElement) =>
    render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={[]}>
            {ui}
        </DashboardProfileProvider>,
    );

const makeRoomSubscription = (overrides: Partial<RoomSubscriptionCommand> = {}): RoomSubscriptionCommand => ({
    id: 'sub-1',
    roomId: 'room-1',
    name: 'Wifi',
    amount: 300,
    isActive: true,
    ...overrides,
});

const baseProps: BillingPageClientProps = {
    initialRoomSubscriptions: [],
    initialBillingConfig: null,
    initialUtilitySettings: [],
    initialMeterRecords: [],
    initialPaymentMethods: [],
    // เดือนเริ่มต้นมาจาก page.tsx (loadDefaultCycle) ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
    initialCycleMonth: 10,
    initialCycleYear: 2026,
};

describe('BillingPageClient', () => {
    beforeEach(() => {
        vi.mocked(billingCycleAction).mockResolvedValue({
            id: undefined,
            status: undefined,
            totalAmount: 0,
            startDate: new Date('2026-01-01'),
            endDate: new Date('2026-02-01'),
            dueDate: new Date('2026-02-05'),
            cycleMonth: 1,
            cycleYear: 2026,
            invoice: [
                {
                    id: undefined,
                    roomId: 'room-1',
                    roomName: 'A101',
                    baseRent: 3000,
                    grandTotal: 0,
                    status: undefined,
                    meter: [],
                    invoiceItems: [],
                },
            ],
        });
        vi.mocked(billingCyclePeriodPreviewAction).mockResolvedValue({
            success: false, code: 'X', statusCode: 500, message: 'x',
        });
        vi.mocked(billingCycleStaleDraftReadAction).mockResolvedValue({staleInvoiceIds: []});
    });

    it('derives room rows from initialRoomSubscriptions prop directly, with no client-side fetch of static data', async () => {
        renderWithProvider(
            <BillingPageClient
                {...baseProps}
                initialRoomSubscriptions={[
                    makeRoomSubscription({id: 'sub-1', roomId: 'room-1', isActive: true}),
                    makeRoomSubscription({id: 'sub-2', roomId: 'room-1', isActive: true}),
                    makeRoomSubscription({id: 'sub-3', roomId: 'room-1', isActive: false}),
                ]}
            />,
        );

        // รอให้ cycle fetch (mock) resolve ก่อน — BillingCycleSkeleton (มี <table> ของตัวเองด้วย) จะถูกแทนที่
        // ด้วย BillingRoomList ตัวจริงที่มีข้อมูลห้อง A101 จาก mock cyclePeriod
        await screen.findAllByText('A101');
        const roomTable = screen.getAllByRole('table').find((el) => within(el).queryByText('A101')) as HTMLElement;
        // activeSubscriptionCount column — 2 active + 1 inactive subscription for room-1 → count 2
        expect(within(roomTable).getByText('2')).toBeInTheDocument();
        expect(billingStaticDataReadAction).not.toHaveBeenCalled();
    });

    it("Rule C: the billing page shows the rate from the month's meter readings", async () => {
        // release v0.10.0 ข้อ 6 — อัตราจากการตั้งค่าปัจจุบัน (99) ต้องไม่ถูกแสดงเป็นอัตราที่ใช้ docs/feature/billing/show-month-rates.md
        const base = await vi.mocked(billingCycleAction)({} as never) as IResponseBillingCyclePeriod;
        vi.mocked(billingCycleAction).mockResolvedValue({
            ...base,
            invoice: [{
                ...base.invoice[0],
                meter: [{id: 'm1', type: 'WATER', previousMeter: 10, currentMeter: 20, unitPrice: 18, totalAmount: 180}],
            }],
        });
        renderWithProvider(
            <BillingPageClient
                {...baseProps}
                initialUtilitySettings={[{id: 'u1', type: 'WATER', unitPrice: 99, isActive: true} as never]}
            />,
        );

        expect(await screen.findByTestId('month-rate-WATER')).toHaveTextContent('฿18.00/หน่วย');
        expect(screen.queryByText(/฿99/)).not.toBeInTheDocument();
    });

    // release v0.10.0 ข้อ 7 (AL-33) — docs/fix/billing/past-month-rooms-with-bills.md
    it("Rule A: a moved-out tenant's unpaid bill is listed with a vacant label and can be marked paid", async () => {
        vi.mocked(billingCycleAction).mockResolvedValue({
            id: 'cycle-1', status: 'PUBLISHED', totalAmount: 4500,
            startDate: new Date('2026-09-01'), endDate: new Date('2026-09-30'), dueDate: new Date('2026-10-05'),
            cycleMonth: 9, cycleYear: 2026,
            invoice: [{
                id: 'inv-moved', roomId: 'room-2', roomName: 'A102', baseRent: 3500, grandTotal: 4500, status: 'PUBLISHED',
                roomState: 'VACANT', meter: [], invoiceItems: [], slip: null,
            }],
        });
        vi.mocked(invoiceMarkPaidAction).mockResolvedValue(undefined as never);
        renderWithProvider(<BillingPageClient {...baseProps}/>);

        expect((await screen.findAllByText('ห้องว่างแล้ว (ผู้เช่าย้ายออก)')).length).toBeGreaterThan(0);
        expect(screen.getAllByRole('menuitem', {name: /ยืนยันการชำระเงิน/})[0]).toBeEnabled();
        fireEvent.click(screen.getAllByRole('menuitem', {name: /ทำเครื่องหมายว่าชำระแล้ว \(ไม่มีสลิป\)/})[0]);
        fireEvent.click(await screen.findByRole('button', {name: /ยืนยันชำระแล้ว/}));

        await waitFor(() => expect(invoiceMarkPaidAction).toHaveBeenCalledWith('inv-moved'));
    });

    it('R4: loads the cycle of the initial month chosen by the page', async () => {
        renderWithProvider(<BillingPageClient {...baseProps}/>);

        await waitFor(() => expect(billingCycleAction).toHaveBeenCalledWith(expect.objectContaining({filter: {cycleMonth: 10, cycleYear: 2026}})));
    });

    // Rule E/H — docs/fix/billing/rate-change-flow.md
    it('Rule E/H: shows the stale-draft banner for the month and recreates on the button, then reloads the cycle', async () => {
        vi.mocked(billingCycleStaleDraftReadAction).mockResolvedValue({staleInvoiceIds: ['inv-1']});
        const base = await vi.mocked(billingCycleAction)({} as never) as IResponseBillingCyclePeriod;
        vi.mocked(billingCycleAction).mockResolvedValue({
            ...base, id: 'cycle-1', status: 'DRAFT',
            invoice: [{...base.invoice[0], id: 'inv-1', status: 'DRAFT'}],
        } as never);
        vi.mocked(invoiceStaleDraftRecreateAction).mockResolvedValueOnce({recreatedCount: 1});
        renderWithProvider(<BillingPageClient {...baseProps}/>);

        const button = await screen.findByRole('button', {name: 'สร้างบิลร่างใหม่'});
        const readsBefore = vi.mocked(billingCycleStaleDraftReadAction).mock.calls.length;
        fireEvent.click(button);

        await waitFor(() => expect(invoiceStaleDraftRecreateAction).toHaveBeenCalledWith({cycleMonth: 10, cycleYear: 2026}));
        await waitFor(() => expect(vi.mocked(billingCycleStaleDraftReadAction).mock.calls.length).toBeGreaterThan(readsBefore));
    });

    it('shows no banner when every draft is up to date', async () => {
        renderWithProvider(<BillingPageClient {...baseProps}/>);

        await screen.findAllByText('A101');
        expect(screen.queryByText(/บิลร่างนี้ใช้ข้อมูลเก่า/)).not.toBeInTheDocument();
    });

    // พิมพ์ใบแจ้งหนี้ผู้เช่า — docs/feature/billing/tenant-print-invoice.md
    describe('printing tenant invoices', () => {
        const room = (roomName: string, status: IResponseInvoiceDetail['status']): IResponseInvoiceDetail => ({
            id: `inv-${roomName}`, roomId: `room-${roomName}`, roomName, baseRent: 3000, grandTotal: 3000, status,
            meter: [], invoiceItems: [{id: `item-${roomName}`, name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true}],
            slip: status === 'PAID' ? {id: 's', slipUrl: 'https://x', amount: 3000, paymentDate: new Date('2026-02-03')} : null,
        });
        const cycleWith = (invoices: IResponseInvoiceDetail[]) => {
            vi.mocked(billingCycleAction).mockResolvedValue({
                id: 'cycle-1', status: 'PUBLISHED', totalAmount: 9000,
                startDate: new Date('2026-01-01'), endDate: new Date('2026-02-01'), dueDate: new Date('2026-02-10'),
                cycleMonth: 1, cycleYear: 2026, invoice: invoices,
            });
        };
        const printedRooms = () => within(screen.getByTestId('tenant-print-sheet')).getAllByTestId('tenant-invoice')
            .map((invoice) => within(invoice).getByTestId('tenant-invoice-room').textContent);

        beforeEach(() => {
            vi.spyOn(window, 'print').mockImplementation(() => undefined);
            cycleWith([room('A101', 'PUBLISHED'), room('A102', 'PAID'), room('A103', 'DRAFT')]);
        });

        it('prints only published unpaid invoices by default, never drafts', async () => {
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            fireEvent.click(await screen.findByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'}));

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText(/1 ใบ/)).toBeInTheDocument();
            fireEvent.click(within(dialog).getByRole('button', {name: 'พิมพ์'}));

            await waitFor(() => expect(window.print).toHaveBeenCalled());
            expect(printedRooms()).toEqual(['A101']);
        });

        it('adds paid invoices, stamped and without a QR, when "รวมที่ชำระแล้ว" is ticked', async () => {
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            fireEvent.click(await screen.findByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'}));

            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByRole('checkbox', {name: 'รวมที่ชำระแล้ว'}));
            expect(within(dialog).getByText(/2 ใบ/)).toBeInTheDocument();
            fireEvent.click(within(dialog).getByRole('button', {name: 'พิมพ์'}));

            await waitFor(() => expect(window.print).toHaveBeenCalled());
            expect(printedRooms()).toEqual(['A101', 'A102']);
            const paid = within(screen.getByTestId('tenant-print-sheet')).getAllByTestId('tenant-invoice')[1];
            expect(within(paid).getByTestId('tenant-invoice-paid-stamp')).toBeInTheDocument();
            expect(within(paid).queryByTestId('qr-svg')).not.toBeInTheDocument();
        });

        it('disables "พิมพ์ใบแจ้งหนี้ทั้งหมด" when the cycle has no published invoice', async () => {
            cycleWith([room('A103', 'DRAFT')]);
            renderWithProvider(<BillingPageClient {...baseProps}/>);

            expect(await screen.findByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'})).toBeDisabled();
        });

        it('prints one room with the same layout from the loaded cycle, without fetching a preview', async () => {
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            fireEvent.click((await screen.findAllByRole('menuitem', {name: /พิมพ์ใบแจ้งหนี้/}))[0]);

            await waitFor(() => expect(window.print).toHaveBeenCalled());
            expect(printedRooms()).toHaveLength(1);
            expect(invoicePreviewAction).not.toHaveBeenCalled();
        });
    });
    // แชร์บิลบนมือถือ — docs/fix/billing/share-invoice-image-mobile.md
    describe('sharing an invoice image', () => {
        const room = (roomName: string, status: IResponseInvoiceDetail['status']): IResponseInvoiceDetail => ({
            id: `inv-${roomName}`, roomId: `room-${roomName}`, roomName, baseRent: 3000, grandTotal: 3000, status,
            meter: [], invoiceItems: [{id: `item-${roomName}`, name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true}],
            slip: null,
        });
        const image: InvoiceShareImage = {
            file: new File(['x'], 'invoice-A101.png', {type: 'image/png'}),
            dataUrl: 'data:image/png;base64,QTEwMQ==',
        };
        const stubShare = (canShare: boolean, share = vi.fn().mockResolvedValue(undefined)) => {
            Object.defineProperty(navigator, 'canShare', {configurable: true, value: vi.fn(() => canShare)});
            Object.defineProperty(navigator, 'share', {configurable: true, value: share});
            return share;
        };
        const openDialog = async (menuName: RegExp) => {
            fireEvent.click((await screen.findAllByRole('menuitem', {name: menuName}))[0]);
            return screen.findByRole('dialog');
        };

        beforeEach(() => {
            vi.mocked(billingCycleAction).mockResolvedValue({
                id: 'cycle-1', status: 'PUBLISHED', totalAmount: 6000,
                startDate: new Date('2026-01-01'), endDate: new Date('2026-02-01'), dueDate: new Date('2026-02-10'),
                cycleMonth: 1, cycleYear: 2026, invoice: [room('A101', 'PUBLISHED'), room('A102', 'DRAFT')],
            });
            vi.mocked(invoicePreviewAction).mockImplementation(async ({roomId}) => ({
                mode: 'FINALIZED',
                invoice: {roomId, status: roomId === 'room-A101' ? 'PUBLISHED' : 'DRAFT', grandTotal: 3000,
                    items: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: ''}]},
            }) as never);
            vi.mocked(buildInvoiceShareImage).mockReset().mockResolvedValue(image);
        });
        afterEach(() => {
            Reflect.deleteProperty(navigator, 'canShare');
            Reflect.deleteProperty(navigator, 'share');
        });

        it('Rule A: prepares the invoice image when the preview dialog opens, before the share tap', async () => {
            let finish!: (v: InvoiceShareImage) => void;
            vi.mocked(buildInvoiceShareImage).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);

            await waitFor(() => expect(buildInvoiceShareImage).toHaveBeenCalledWith(expect.objectContaining({roomNumber: 'A101'})));
            expect(await within(dialog).findByRole('button', {name: /กำลังเตรียมรูป/})).toBeDisabled();

            await act(async () => finish(image));
            expect(within(dialog).getByRole('button', {name: /แชร์ใบแจ้งหนี้/})).toBeEnabled();
        });

        // K9-2 — dialog ดูบิลรับ flag จากช่องทางชำระเงินที่เปิดใช้ของหน้า (docs/keen/k9-onboarding-skip-payment-plan.md)
        const promptPay = (isActive: boolean) => ({id: 'pm-1', type: 'PROMPTPAY_QR', label: 'PP', promptPayId: '0812345678', isActive, sortOrder: 0});
        it.each([
            {label: 'no payment method', methods: [], shown: true},
            {label: 'only an inactive payment method', methods: [promptPay(false)], shown: true},
            {label: 'an active payment method', methods: [promptPay(true)], shown: false},
        ])('K9-2: bill view with $label → owner placeholder shown: $shown', async ({methods, shown}) => {
            renderWithProvider(<BillingPageClient {...baseProps} initialPaymentMethods={methods as never}/>);
            const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);

            await within(dialog).findAllByText('ค่าเช่าห้อง');
            expect(within(dialog).queryByTestId('owner-payment-placeholder') !== null).toBe(shown);
        });

        it('Rule B + C: calls navigator.share synchronously from the tap with only the prepared PNG file', async () => {
            const share = stubShare(true);
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);
            const button = await within(dialog).findByRole('button', {name: /แชร์ใบแจ้งหนี้/});
            await waitFor(() => expect(button).toBeEnabled());

            fireEvent.click(button);
            // ไม่มี await ระหว่าง click กับ assertion — share() ต้องถูกเรียกภายใน click handler เอง (user activation)
            expect(share).toHaveBeenCalledTimes(1);
            expect(share).toHaveBeenCalledWith({files: [image.file]});
        });

        it('Rule D: never shares text-only when file sharing is unsupported — shows the image to long-press instead', async () => {
            const share = stubShare(false);
            const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click');
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);
            const button = await within(dialog).findByRole('button', {name: /แชร์ใบแจ้งหนี้/});
            await waitFor(() => expect(button).toBeEnabled());

            fireEvent.click(button);

            expect(share).not.toHaveBeenCalled();
            expect(anchorClick).not.toHaveBeenCalled();
            expect(within(dialog).getByRole('img', {name: /ใบแจ้งหนี้ห้อง A101/})).toHaveAttribute('src', image.dataUrl);
            expect(within(dialog).getByText('กดค้างเพื่อบันทึกรูป')).toBeInTheDocument();
            anchorClick.mockRestore();
        });

        it('Rule E: falls back to the save-image view when the browser refuses the share', async () => {
            stubShare(true, vi.fn().mockRejectedValue(new DOMException('no activation', 'NotAllowedError')));
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);
            const button = await within(dialog).findByRole('button', {name: /แชร์ใบแจ้งหนี้/});
            await waitFor(() => expect(button).toBeEnabled());

            fireEvent.click(button);

            expect(await within(dialog).findByText('กดค้างเพื่อบันทึกรูป')).toBeInTheDocument();
        });

        // แชร์บน PC — docs/fix/billing/share-invoice-image-mobile.md (ส่วนเพิ่ม)
        describe('on a mouse device', () => {
            class FakeClipboardItem {
                constructor(readonly items: Record<string, Blob>) {}
            }
            const stubClipboard = (write = vi.fn().mockResolvedValue(undefined)) => {
                vi.stubGlobal('ClipboardItem', FakeClipboardItem);
                Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {write}});
                return write;
            };
            const openReadyDialog = async () => {
                renderWithProvider(<BillingPageClient {...baseProps}/>);
                const dialog = await openDialog(/แชร์ใบแจ้งหนี้/);
                const copy = await within(dialog).findByRole('button', {name: 'คัดลอกรูป'});
                await waitFor(() => expect(copy).toBeEnabled());
                return {dialog, copy};
            };

            beforeEach(() => {
                vi.mocked(useShareEnvironment).mockReturnValue({isDesktop: true, isMac: false});
                vi.mocked(toast.success).mockClear();
            });
            afterEach(() => {
                vi.mocked(useShareEnvironment).mockReturnValue({isDesktop: false, isMac: false});
                vi.unstubAllGlobals();
                Reflect.deleteProperty(navigator, 'clipboard');
            });

            it('Rule H: never calls navigator.share on a mouse device', async () => {
                const share = stubShare(true);
                stubClipboard();
                const {dialog, copy} = await openReadyDialog();
                expect(within(dialog).queryByRole('button', {name: /แชร์ใบแจ้งหนี้/})).not.toBeInTheDocument();
                fireEvent.click(copy);
                expect(share).not.toHaveBeenCalled();
            });

            it('Rule I + J: copies the prepared PNG synchronously from the click and tells the owner to paste with Ctrl+V', async () => {
                const write = stubClipboard();
                const {copy} = await openReadyDialog();

                fireEvent.click(copy);
                expect(write).toHaveBeenCalledTimes(1);
                const [items] = write.mock.calls[0] as [FakeClipboardItem[]];
                expect(items[0].items).toEqual({'image/png': image.file});
                await waitFor(() => expect(toast.success).toHaveBeenCalledWith('คัดลอกรูปแล้ว ไปที่แชท LINE แล้วกด Ctrl+V เพื่อวาง'));
            });

            it('Rule J: uses ⌘+V on a Mac', async () => {
                vi.mocked(useShareEnvironment).mockReturnValue({isDesktop: true, isMac: true});
                stubClipboard();
                const {dialog, copy} = await openReadyDialog();
                expect(within(dialog).getByText('คัดลอกแล้วไปวางในแชท LINE ด้วย ⌘+V')).toBeInTheDocument();

                fireEvent.click(copy);
                await waitFor(() => expect(toast.success).toHaveBeenCalledWith('คัดลอกรูปแล้ว ไปที่แชท LINE แล้วกด ⌘+V เพื่อวาง'));
            });

            it('Rule K: shows a Thai message and keeps download when copying fails', async () => {
                stubClipboard(vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')));
                const {dialog, copy} = await openReadyDialog();

                fireEvent.click(copy);

                expect(await within(dialog).findByRole('alert')).toHaveTextContent('คัดลอกรูปไม่ได้ในเบราว์เซอร์นี้');
                expect(within(dialog).getByRole('button', {name: 'ดาวน์โหลดรูป'})).toBeEnabled();
                expect(toast.success).not.toHaveBeenCalled();
            });

            it('Rule L: downloads the prepared image as invoice-<room>.png', async () => {
                stubClipboard();
                URL.createObjectURL = vi.fn(() => 'blob:invoice');
                URL.revokeObjectURL = vi.fn();
                const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
                const {dialog} = await openReadyDialog();

                fireEvent.click(within(dialog).getByRole('button', {name: 'ดาวน์โหลดรูป'}));

                expect(URL.createObjectURL).toHaveBeenCalledWith(image.file);
                expect((anchorClick.mock.contexts[0] as HTMLAnchorElement).download).toBe('invoice-A101.png');
                anchorClick.mockRestore();
            });
        });

        it('Rule F: does not prepare a share image for a draft invoice', async () => {
            renderWithProvider(<BillingPageClient {...baseProps}/>);
            await openDialog(/ดูตัวอย่างบิล/);
            expect(await screen.findByText(/แชร์ได้หลังเผยแพร่บิล/)).toBeInTheDocument();
            expect(buildInvoiceShareImage).not.toHaveBeenCalled();
        });
    });

    // K9-3 — หน้าออกบิลเมื่อไม่มีช่องทางชำระเงินที่เปิดใช้: แถบเหลืองถาวร + บรรทัดเตือนในกล่องเผยแพร่ทั้งหมด ไม่บล็อกอะไร
    // ดู docs/keen/k9-onboarding-skip-payment-plan.md §K9-3 (owner decision 1, 4, 6)
    describe('K9-3 payment alerts', () => {
        const promptPay = (isActive: boolean) => ({id: 'pm-1', type: 'PROMPTPAY_QR', label: 'PP', promptPayId: '0812345678', isActive, sortOrder: 0});
        const draftRoom = (roomName: string): IResponseInvoiceDetail => ({
            id: `inv-${roomName}`, roomId: `room-${roomName}`, roomName, baseRent: 3000, grandTotal: 3000, status: 'DRAFT',
            meter: [], invoiceItems: [{id: `item-${roomName}`, name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true}],
            slip: null,
        });

        beforeEach(() => {
            vi.mocked(billingCycleAction).mockResolvedValue({
                id: 'cycle-1', status: 'DRAFT', totalAmount: 6000,
                startDate: new Date('2026-01-01'), endDate: new Date('2026-02-01'), dueDate: new Date('2026-02-10'),
                cycleMonth: 1, cycleYear: 2026, invoice: [draftRoom('A101'), draftRoom('A102')],
            });
            vi.mocked(invoicePublishAction).mockReset();
        });

        it.each([
            {label: 'no payment method', methods: [], shown: true},
            {label: 'only an inactive payment method', methods: [promptPay(false)], shown: true},
            {label: 'an active payment method', methods: [promptPay(true)], shown: false},
        ])('Rule P1/E2: billing page with $label → amber alert shown: $shown', async ({methods, shown}) => {
            renderWithProvider(<BillingPageClient {...baseProps} initialPaymentMethods={methods as never}/>);
            await screen.findAllByText('A101');

            const alert = screen.queryByTestId('payment-info-alert');
            expect(alert !== null).toBe(shown);
            if (alert) {
                expect(alert).toHaveTextContent('ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง');
                expect(alert.className).toMatch(/amber/);
                expect(within(alert).getByRole('link', {name: 'ใส่ช่องทางชำระเงิน'})).toHaveAttribute('href', '/settings/payment-methods');
            }
        });

        it.each([
            {label: 'no payment method', methods: [], shown: true},
            {label: 'an active payment method', methods: [promptPay(true)], shown: false},
        ])('Rule P2/E2: publish-all confirm with $label → warning line shown: $shown', async ({methods, shown}) => {
            renderWithProvider(<BillingPageClient {...baseProps} initialPaymentMethods={methods as never}/>);
            fireEvent.click(await screen.findByRole('button', {name: 'เผยแพร่ทั้งหมด'}));

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).queryByTestId('publish-all-no-payment-warning') !== null).toBe(shown);
            expect(within(dialog).getByRole('button', {name: 'เผยแพร่'})).toBeEnabled();
        });

        it('Rule P3: single publish shows no popup without payment info', async () => {
            vi.mocked(invoicePublishAction).mockResolvedValue(undefined as never);
            renderWithProvider(<BillingPageClient {...baseProps} initialPaymentMethods={[]}/>);

            fireEvent.click((await screen.findAllByRole('menuitem', {name: /เผยแพร่บิล/}))[0]);

            await waitFor(() => expect(invoicePublishAction).toHaveBeenCalledWith('inv-A101'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });
});
