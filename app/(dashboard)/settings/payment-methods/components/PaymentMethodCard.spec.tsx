// @vitest-environment jsdom
import {describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import type {ReactNode} from 'react';
import type {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';

// เมนู Radix เปิดด้วย pointer event ที่ jsdom ไม่รองรับครบ — แสดงรายการตรงๆ
vi.mock('@/components/ui/dropdown-menu', () => ({
    DropdownMenu: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuTrigger: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuContent: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({children, onClick}: { children: ReactNode, onClick?: () => void }) => (
        <button role="menuitem" onClick={onClick}>{children}</button>
    ),
}));

import {PaymentMethodCard} from './PaymentMethodCard';

// K17 — การ์ดมือถือ 1 ใบต่อ 1 ช่องทาง ดู docs/feature/settings/k17-payment-methods-mobile.md
const promptPay: IResponsePaymentMethod = {
    id: 'pm-1', type: 'PROMPTPAY_QR', label: 'บัญชีหลัก', promptPayId: '0812345678', isActive: true, sortOrder: 0,
};
const bank: IResponsePaymentMethod = {
    id: 'pm-2', type: 'BANK_TRANSFER', label: 'บัญชีธนาคาร', bankName: 'กสิกรไทย', accountName: 'นาย ก',
    accountNumber: '123-4-56789-0', isActive: false, sortOrder: 1,
};

const renderCard = (item: IResponsePaymentMethod, onEdit = vi.fn(), onDelete = vi.fn()) =>
    render(<PaymentMethodCard item={item} onEdit={onEdit} onDelete={onDelete}/>);

describe('PaymentMethodCard', () => {
    it('Rule A: shows the PromptPay id for a PromptPay method', () => {
        renderCard(promptPay);
        const card = screen.getByTestId('payment-method-card');
        expect(card).toHaveTextContent('บัญชีหลัก');
        expect(card).toHaveTextContent('พร้อมเพย์');
        expect(card).toHaveTextContent('0812345678');
    });

    it('Rule A: shows bank, account name and number for a bank-transfer method', () => {
        renderCard(bank);
        const card = screen.getByTestId('payment-method-card');
        expect(card).toHaveTextContent('บัญชีธนาคาร');
        expect(card).toHaveTextContent('โอนผ่านธนาคาร');
        expect(card).toHaveTextContent('กสิกรไทย');
        expect(card).toHaveTextContent('นาย ก');
        expect(card).toHaveTextContent('123-4-56789-0');
    });

    it('Rule A: shows whether the method is active', () => {
        const {unmount} = renderCard(promptPay);
        expect(screen.getByTestId('payment-method-card')).toHaveTextContent('เปิดใช้งาน');
        unmount();
        renderCard(bank);
        expect(screen.getByTestId('payment-method-card')).toHaveTextContent('ปิดใช้งาน');
    });

    it('Rule B: calls onEdit / onDelete from the card menu', () => {
        const onEdit = vi.fn();
        const onDelete = vi.fn();
        renderCard(promptPay, onEdit, onDelete);
        expect(screen.getByRole('button', {name: 'Open menu'})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('menuitem', {name: 'แก้ไข'}));
        expect(onEdit).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('menuitem', {name: 'ลบ'}));
        expect(onDelete).toHaveBeenCalledTimes(1);
    });
});
