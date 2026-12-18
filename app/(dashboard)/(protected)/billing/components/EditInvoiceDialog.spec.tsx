// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, within, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {EditInvoiceDialog} from './EditInvoiceDialog';
import {EditInvoiceData} from './billing.types';
import {invoiceItemReviseAction} from '@/server/billing/infrastructure/actions/invoiceItemRevise.action';
import {roomSubscriptionGroupOptionsAction} from '@/server/billing/infrastructure/actions/roomSubscriptionGroupOptions.action';

vi.mock('@/server/billing/infrastructure/actions/invoiceItemRevise.action', () => ({
    invoiceItemReviseAction: vi.fn(),
}));

vi.mock('@/server/billing/infrastructure/actions/roomSubscriptionGroupOptions.action', () => ({
    roomSubscriptionGroupOptionsAction: vi.fn().mockResolvedValue([]),
}));

// Radix Select ใช้ pointer capture/scrollIntoView ที่ jsdom ไม่มี
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const makeData = (overrides: Partial<EditInvoiceData> = {}): EditInvoiceData => ({
    roomId: 'room-1',
    roomNumber: 'A101',
    invoiceId: 'invoice-1',
    baseRent: 3000,
    meterItems: [],
    adjustmentItems: [],
    specialChargeItems: [],
    subscriptionItems: [],
    ...overrides,
});

const baseProps = {
    onClose: vi.fn(),
    onSuccess: vi.fn(),
};

const fillReason = () => {
    fireEvent.input(screen.getByPlaceholderText('เช่น มิเตอร์อ่านผิด แก้ไขให้ตรงจริง'), {
        target: {value: 'เพิ่มมิเตอร์ที่ตกหล่น'},
    });
};

const fillSlot = (rowTitle: string, values: {prevReading: string; currReading: string}) => {
    const row = screen.getByText(rowTitle).closest('div')?.parentElement as HTMLElement;
    fireEvent.input(within(row).getByPlaceholderText('เลขมิเตอร์เก่า'), {target: {value: values.prevReading}});
    fireEvent.input(within(row).getByPlaceholderText('เลขมิเตอร์ใหม่'), {target: {value: values.currReading}});
};

describe('EditInvoiceDialog — meter create (op: create, category: UTILITY, one fixed slot per type)', () => {
    it('shows add buttons for both ELECTRIC and WATER when there are no meter items at all (create-only case)', () => {
        render(<EditInvoiceDialog data={makeData()} {...baseProps}/>);
        expect(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /เพิ่มค่าน้ำประปา/})).toBeInTheDocument();
    });

    it('hides the add-electric button (but keeps add-water) when an ELECTRIC item is already recorded', () => {
        render(<EditInvoiceDialog data={makeData({
            meterItems: [{invoiceItemId: 'item-1', type: 'ELECTRIC', label: 'ค่าไฟฟ้า', prevReading: 10, currReading: 50, amount: 400}],
        })} {...baseProps}/>);
        expect(screen.queryByRole('button', {name: /เพิ่มค่าไฟฟ้า/})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: /เพิ่มค่าน้ำประปา/})).toBeInTheDocument();
    });

    it('reveals the ELECTRIC slot fields and hides only the ELECTRIC add button when clicked, leaving WATER add button untouched', () => {
        render(<EditInvoiceDialog data={makeData()} {...baseProps}/>);
        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/}));

        expect(screen.queryByRole('button', {name: /เพิ่มค่าไฟฟ้า/})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: /เพิ่มค่าน้ำประปา/})).toBeInTheDocument();
        expect(screen.getByText('ค่าไฟฟ้า (รายการใหม่)')).toBeInTheDocument();
    });

    it('brings back the add button when the opened slot is removed', () => {
        render(<EditInvoiceDialog data={makeData()} {...baseProps}/>);
        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/}));
        fireEvent.click(screen.getByTitle('ลบรายการมิเตอร์ใหม่นี้'));
        expect(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/})).toBeInTheDocument();
        expect(screen.queryByText('ค่าไฟฟ้า (รายการใหม่)')).not.toBeInTheDocument();
    });

    it('shows a validation error when currReading is less than prevReading on an opened slot', async () => {
        render(<EditInvoiceDialog data={makeData()} {...baseProps}/>);
        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/}));
        fillSlot('ค่าไฟฟ้า (รายการใหม่)', {prevReading: '100', currReading: '50'});
        fillReason();

        fireEvent.click(screen.getByRole('button', {name: 'บันทึกการแก้ไข'}));

        expect(await screen.findByText('เลขมิเตอร์ใหม่ต้องไม่น้อยกว่าเลขมิเตอร์เก่า')).toBeInTheDocument();
        expect(invoiceItemReviseAction).not.toHaveBeenCalled();
    });

    it('submits both ELECTRIC and WATER as separate op: create / category: UTILITY entries with the fixed type baked in (create-only case)', async () => {
        vi.mocked(invoiceItemReviseAction).mockResolvedValueOnce(undefined as any);
        render(<EditInvoiceDialog data={makeData()} {...baseProps}/>);

        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าไฟฟ้า/}));
        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าน้ำประปา/}));
        fillSlot('ค่าไฟฟ้า (รายการใหม่)', {prevReading: '100', currReading: '155'});
        fillSlot('ค่าน้ำประปา (รายการใหม่)', {prevReading: '10', currReading: '15'});
        fillReason();

        fireEvent.click(screen.getByRole('button', {name: 'บันทึกการแก้ไข'}));

        await waitFor(() => expect(invoiceItemReviseAction).toHaveBeenCalledTimes(1));
        const payload = vi.mocked(invoiceItemReviseAction).mock.calls[0][0];
        expect(payload.items).toContainEqual({
            op: 'create', category: 'UTILITY',
            input: {type: 'ELECTRIC', prevReading: 100, currReading: 155},
        });
        expect(payload.items).toContainEqual({
            op: 'create', category: 'UTILITY',
            input: {type: 'WATER', prevReading: 10, currReading: 15},
        });
        // create-only case: no existing meterItems means no update ops for UTILITY in the batch
        expect(payload.items.filter((i: any) => i.category === 'UTILITY' || (i.op === 'update' && i.invoiceItemId?.startsWith('meter')))).toHaveLength(2);
    });
});

// ค่าบริการเสริมรายเดือนในบิลทำงานแบบกลุ่มเดียวกับหน้า Settings — docs/fix/billing/edit-invoice-subscription-mechanic.md
describe('EditInvoiceDialog — room subscription follows the Settings group mechanic', () => {
    const parking = {invoiceItemId: 'sub-item-1', name: 'ค่าที่จอดรถ', amount: 200};
    const groups = [{name: 'ค่าที่จอดรถ', amount: 200}, {name: 'ค่าเน็ตเสริม', amount: 199}];

    const openNewSubscriptionPicker = async () => {
        fireEvent.click(screen.getByRole('button', {name: /เพิ่มค่าบริการเสริมรายเดือน/}));
        const trigger = await screen.findByRole('combobox', {name: 'เลือกรายการค่าบริการเสริม'});
        fireEvent.keyDown(trigger, {key: 'Enter'});
    };

    it('shows the name of an existing subscription as text, not an editable input', () => {
        render(<EditInvoiceDialog data={makeData({subscriptionItems: [parking]})} {...baseProps}/>);
        expect(screen.getByText('ค่าที่จอดรถ')).toBeInTheDocument();
        expect(screen.queryByDisplayValue('ค่าที่จอดรถ')).not.toBeInTheDocument();
    });

    it('sends only the amount when an existing subscription is revised', async () => {
        vi.mocked(invoiceItemReviseAction).mockResolvedValueOnce(undefined as any);
        render(<EditInvoiceDialog data={makeData({subscriptionItems: [parking]})} {...baseProps}/>);
        fireEvent.input(screen.getByDisplayValue('200'), {target: {value: '250'}});
        fillReason();

        fireEvent.click(screen.getByRole('button', {name: 'บันทึกการแก้ไข'}));

        await waitFor(() => expect(invoiceItemReviseAction).toHaveBeenCalled());
        const payload = vi.mocked(invoiceItemReviseAction).mock.calls.at(-1)![0];
        expect(payload.items).toContainEqual({op: 'update', invoiceItemId: 'sub-item-1', input: {amount: 250}});
    });

    it('offers existing groups the room does not have yet, plus a new item', async () => {
        vi.mocked(roomSubscriptionGroupOptionsAction).mockResolvedValue(groups);
        render(<EditInvoiceDialog data={makeData({subscriptionItems: [parking]})} {...baseProps}/>);
        await openNewSubscriptionPicker();

        expect(await screen.findByRole('option', {name: /ค่าเน็ตเสริม/})).toBeInTheDocument();
        expect(screen.getByRole('option', {name: 'รายการใหม่'})).toBeInTheDocument();
        expect(screen.queryByRole('option', {name: /ค่าที่จอดรถ/})).not.toBeInTheDocument();
    });

    it('creates the subscription with the picked group name and amount', async () => {
        vi.mocked(roomSubscriptionGroupOptionsAction).mockResolvedValue(groups);
        vi.mocked(invoiceItemReviseAction).mockResolvedValueOnce(undefined as any);
        render(<EditInvoiceDialog data={makeData({subscriptionItems: [parking]})} {...baseProps}/>);
        await openNewSubscriptionPicker();
        fireEvent.click(await screen.findByRole('option', {name: /ค่าเน็ตเสริม/}));
        fillReason();

        fireEvent.click(screen.getByRole('button', {name: 'บันทึกการแก้ไข'}));

        await waitFor(() => expect(invoiceItemReviseAction).toHaveBeenCalled());
        const payload = vi.mocked(invoiceItemReviseAction).mock.calls.at(-1)![0];
        expect(payload.items).toContainEqual({op: 'create', category: 'SUBSCRIPTION', input: {name: 'ค่าเน็ตเสริม', amount: 199}});
    });

    it('rejects a new item whose name the room already has', async () => {
        vi.mocked(roomSubscriptionGroupOptionsAction).mockResolvedValue(groups);
        vi.mocked(invoiceItemReviseAction).mockClear();
        render(<EditInvoiceDialog data={makeData({subscriptionItems: [parking]})} {...baseProps}/>);
        await openNewSubscriptionPicker();
        fireEvent.click(await screen.findByRole('option', {name: 'รายการใหม่'}));
        fireEvent.input(screen.getByPlaceholderText('รายการ เช่น ค่าที่จอดรถ'), {target: {value: 'ค่าที่จอดรถ'}});
        fireEvent.input(screen.getAllByPlaceholderText('จำนวนเงิน').at(-1)!, {target: {value: '300'}});
        fillReason();

        fireEvent.click(screen.getByRole('button', {name: 'บันทึกการแก้ไข'}));

        expect(await screen.findByText('ห้องนี้มีรายการนี้อยู่แล้ว')).toBeInTheDocument();
        expect(invoiceItemReviseAction).not.toHaveBeenCalled();
    });
});

// เลขครั้งก่อนของเลขที่ไม่ใช่เลขแรก = เลขของเดือนก่อน แก้ที่นี่ไม่ได้ — docs/fix/meter/meter-reading-correction.md Rule D
describe('EditInvoiceDialog — previous meter reading follows the chain', () => {
    const meterItem = (isFirstReading: boolean) => ({
        invoiceItemId: 'item-1', type: 'ELECTRIC' as const, label: 'ค่าไฟฟ้า', prevReading: 50, currReading: 90, amount: 320, isFirstReading,
    });
    const prevInput = () => screen.getByText('เลขมิเตอร์เก่า').parentElement!.querySelector('input')!;

    it('locks the previous reading when it comes from the earlier month', () => {
        render(<EditInvoiceDialog data={makeData({meterItems: [meterItem(false)]})} {...baseProps}/>);

        expect(prevInput()).toHaveAttribute('readonly');
        expect(screen.getByText(/มาจากเลขของเดือนก่อน/)).toBeInTheDocument();
    });

    it('keeps the previous reading editable on the first reading of the room', () => {
        render(<EditInvoiceDialog data={makeData({meterItems: [meterItem(true)]})} {...baseProps}/>);

        expect(prevInput()).not.toHaveAttribute('readonly');
        expect(screen.queryByText(/มาจากเลขของเดือนก่อน/)).not.toBeInTheDocument();
    });

    it('still sends the locked previous reading with a current reading change', async () => {
        vi.mocked(invoiceItemReviseAction).mockResolvedValueOnce({} as never);
        render(<EditInvoiceDialog data={makeData({meterItems: [meterItem(false)]})} {...baseProps}/>);

        fireEvent.input(screen.getByText('เลขมิเตอร์ใหม่').parentElement!.querySelector('input')!, {target: {value: '95'}});
        fireEvent.input(screen.getByPlaceholderText('เช่น มิเตอร์อ่านผิด แก้ไขให้ตรงจริง'), {target: {value: 'จดผิด'}});
        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));

        await waitFor(() => expect(invoiceItemReviseAction).toHaveBeenCalledWith(expect.objectContaining({
            items: expect.arrayContaining([
                expect.objectContaining({op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 50, newCurrReading: 95}}),
            ]),
        })));
    });
});
