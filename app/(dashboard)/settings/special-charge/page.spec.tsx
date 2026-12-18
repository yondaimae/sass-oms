// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import type {ReactNode} from 'react';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/hooks/useRequirePermission', () => ({useRequirePermission: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/specialChargeList.action', () => ({specialChargeListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/specialChargeDelete.action', () => ({specialChargeDeleteAction: vi.fn()}));
vi.mock('@/server/rooms/infrastructure/actions/roomList.action', () => ({roomListAction: vi.fn()}));
vi.mock('@/components/common/draftBillWarning', () => ({warnIfDraftBill: vi.fn()}));
vi.mock('@/components/special-charge/form', () => ({default: () => null}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));
// เมนู Radix เปิดด้วย pointer event ที่ jsdom ไม่รองรับครบ — แสดงรายการตรงๆ
vi.mock('@/components/ui/dropdown-menu', () => ({
    DropdownMenu: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuTrigger: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuContent: ({children}: { children: ReactNode }) => <div>{children}</div>,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({children, onClick, disabled}: { children: ReactNode, onClick?: () => void, disabled?: boolean }) => (
        <button role="menuitem" onClick={onClick} disabled={disabled}>{children}</button>
    ),
}));

import {specialChargeListAction} from '@/server/billing/infrastructure/actions/specialChargeList.action';
import {specialChargeDeleteAction} from '@/server/billing/infrastructure/actions/specialChargeDelete.action';
import {roomListAction} from '@/server/rooms/infrastructure/actions/roomList.action';
import {warnIfDraftBill} from '@/components/common/draftBillWarning';
import {toast} from 'sonner';
import SpecialChargePage from './page';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const charge = {id: 'sc-1', roomId: 'room-1', description: 'ค่าซ่อมประตู', amount: 300, isPaid: false, isLocked: false};

async function confirmDelete() {
    render(<SpecialChargePage/>);
    fireEvent.click((await screen.findAllByRole('menuitem', {name: 'ลบ'}))[0]);
    fireEvent.click(screen.getByRole('button', {name: 'ลบ'}));
}

describe('SpecialChargePage delete', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(specialChargeListAction).mockResolvedValue({data: [charge], total: 1});
        vi.mocked(roomListAction).mockResolvedValue({data: [{id: 'room-1', name: 'A101'}], total: 1} as never);
    });

    it('shows the server error instead of "deleted" when the server refuses the delete', async () => {
        vi.mocked(specialChargeDeleteAction).mockResolvedValueOnce({
            success: false, code: 'error.billing.specialChargeBillingCycleLocked', statusCode: 400,
            message: 'error.billing.specialChargeBillingCycleLocked',
        } as never);

        await confirmDelete();

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
            'บิลของเดือนนี้เผยแพร่แล้ว — เลือกวันที่ในเดือนที่ยังไม่ออกบิล หรือแก้ไขผ่านหน้าบิล (แก้ไขบิล)'));
        expect(toast.success).not.toHaveBeenCalled();
        expect(warnIfDraftBill).not.toHaveBeenCalled();
    });

    it('shows "deleted" and checks for a stale draft bill when the delete succeeds', async () => {
        vi.mocked(specialChargeDeleteAction).mockResolvedValueOnce(undefined);

        await confirmDelete();

        await waitFor(() => expect(toast.success).toHaveBeenCalled());
        expect(specialChargeDeleteAction).toHaveBeenCalledWith('sc-1');
        expect(toast.error).not.toHaveBeenCalled();
        expect(warnIfDraftBill).toHaveBeenCalled();
    });
});
