// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseCancel.action', () => ({tenantPlanPurchaseCancelAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), dismiss: vi.fn()})}));

import {toast} from 'sonner';
import {tenantPlanPurchaseCancelAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseCancel.action';
import {PlanPurchaseCancelDialog} from './PlanPurchaseCancelDialog';

afterEach(cleanup);

describe('PlanPurchaseCancelDialog', () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    beforeEach(() => vi.clearAllMocks());

    it('confirms which plan is being canceled and that a new purchase can be sent', () => {
        render(<PlanPurchaseCancelDialog purchase={{id: 'p-1', planName: 'Starter'}} onClose={onClose} onSuccess={onSuccess}/>);
        expect(screen.getByRole('dialog')).toHaveTextContent('Starter');
        expect(screen.getByRole('dialog')).toHaveTextContent('ออกใบสั่งซื้อใหม่');
    });

    it('cancels the purchase, toasts, refreshes and closes on success', async () => {
        vi.mocked(tenantPlanPurchaseCancelAction).mockResolvedValueOnce({id: 'p-1'});
        render(<PlanPurchaseCancelDialog purchase={{id: 'p-1', planName: 'Starter'}} onClose={onClose} onSuccess={onSuccess}/>);

        fireEvent.click(screen.getByRole('button', {name: 'ยืนยันยกเลิก'}));

        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
        expect(tenantPlanPurchaseCancelAction).toHaveBeenCalledWith({purchaseId: 'p-1'});
        expect(toast.success).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });

    it('keeps the page as is and shows the error when an admin already decided the purchase', async () => {
        vi.mocked(tenantPlanPurchaseCancelAction).mockResolvedValueOnce({
            success: false, code: 'error.tenant.planPurchaseNotPending', statusCode: 409, message: 'รายการนี้ถูกตรวจสอบหรือยกเลิกไปแล้ว',
        });
        render(<PlanPurchaseCancelDialog purchase={{id: 'p-1', planName: 'Starter'}} onClose={onClose} onSuccess={onSuccess}/>);

        fireEvent.click(screen.getByRole('button', {name: 'ยืนยันยกเลิก'}));

        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(onSuccess).not.toHaveBeenCalled();
    });

    it('warns that a new order is priced again on the day it is sent (upgrade credit shrinks daily)', () => {
        render(<PlanPurchaseCancelDialog purchase={{id: 'p-1', planName: 'Starter'}} onClose={onClose} onSuccess={onSuccess}/>);
        expect(screen.getByTestId('cancel-reprice-note')).toHaveTextContent('คำนวณใหม่ตามวันที่เหลือ ณ วันที่ออกใบ');
    });
});
