// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, afterEach} from 'vitest';
import {render, screen, fireEvent, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {OrderCard} from './order-card';
import {IResponseOrder} from '@/server/order/applications/dto/order.dto';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});
afterEach(cleanup);

const base: IResponseOrder = {
    id: 'o-1', customerName: 'คุณแอน', channel: 'LINE', orderedOn: '2026-12-20', dueOn: '2026-12-24', itemsAmount: 450, shippingAmount: 50,
    totalAmount: 500, status: 'DONE', note: null, cancelledAt: null, doneAt: '2026-12-22T09:00:00.000Z',
    items: [], packs: [], presets: [], presetBalls: 0, singleBalls: 10, totalBalls: 10, packCapacity: 10,
};

const renderCard = (order: IResponseOrder, canReopen: boolean, onReopen = vi.fn()) => {
    render(<OrderCard order={order} busy={false} canChange canDelete canReopen={canReopen} onEdit={vi.fn()} onCancel={vi.fn()} onDelete={vi.fn()} onReopen={onReopen}/>);
    return onReopen;
};

// B6b — การ์ดออเดอร์ที่เสร็จแล้ว = อ่านอย่างเดียว มีแค่ "ย้อนเป็นค้าง" (change_packing)
describe('OrderCard — DONE (B6b)', () => {
    it('Rule: ไม่มีปุ่มแก้/ยกเลิก/ลบ แม้มีสิทธิ์ change_order/delete_order · แสดงวันที่เสร็จ', () => {
        renderCard(base, true);
        expect(screen.queryByRole('button', {name: 'แก้'})).toBeNull();
        expect(screen.queryByRole('button', {name: 'ยกเลิก'})).toBeNull();
        expect(screen.queryByRole('button', {name: 'ลบ'})).toBeNull();
        expect(screen.getByTestId('order-card-done-on')).toBeInTheDocument();
    });

    it('Rule: มีปุ่ม "ย้อนเป็นค้าง" เฉพาะเมื่อมี change_packing', () => {
        const onReopen = renderCard(base, true);
        fireEvent.click(screen.getByRole('button', {name: 'ย้อนเป็นค้าง'}));
        expect(onReopen).toHaveBeenCalledTimes(1);
        cleanup();
        renderCard(base, false);
        expect(screen.queryByRole('button', {name: 'ย้อนเป็นค้าง'})).toBeNull();
    });

    it('Rule: การ์ดค้างไม่มีปุ่มย้อน', () => {
        renderCard({...base, status: 'PENDING', doneAt: null}, true);
        expect(screen.queryByRole('button', {name: 'ย้อนเป็นค้าง'})).toBeNull();
        expect(screen.getByRole('button', {name: 'แก้'})).toBeInTheDocument();
    });
});
