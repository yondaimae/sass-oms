// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {PlanPurchaseStatusNotice} from './PlanPurchaseStatusNotice';

afterEach(cleanup);

const base = {id: 'p-1', orderNo: 'PO000001', expiresAt: null, planName: 'Basic', createdAt: new Date('2026-09-24T00:00:00.000Z'), rejectReason: null};

describe('PlanPurchaseStatusNotice', () => {
    it('renders nothing when the tenant never bought or the last purchase is already approved', () => {
        const {container: none} = render(<PlanPurchaseStatusNotice latest={null}/>);
        expect(none).toBeEmptyDOMElement();
        const {container: approved} = render(<PlanPurchaseStatusNotice latest={{...base, status: 'APPROVED'}}/>);
        expect(approved).toBeEmptyDOMElement();
    });

    it('shows a waiting-for-review notice for a PENDING purchase', () => {
        render(<PlanPurchaseStatusNotice latest={{...base, status: 'PENDING'}}/>);
        const notice = screen.getByTestId('plan-purchase-notice');
        expect(notice).toHaveAttribute('data-status', 'PENDING');
        expect(notice).toHaveTextContent('รอเจ้าหน้าที่ตรวจสอบ');
        expect(notice).toHaveTextContent('Basic');
    });

    it('shows the admin reason for a REJECTED purchase and says the owner can submit again', () => {
        render(<PlanPurchaseStatusNotice latest={{...base, status: 'REJECTED', rejectReason: 'ยอดโอนไม่ตรงกับราคาแผน'}}/>);
        const notice = screen.getByTestId('plan-purchase-notice');
        expect(notice).toHaveAttribute('data-status', 'REJECTED');
        expect(notice).toHaveTextContent('ยอดโอนไม่ตรงกับราคาแผน');
        expect(notice).toHaveTextContent('ออกใบสั่งซื้อใหม่');
    });

    it('shows no notice when the latest purchase was canceled by the owner', () => {
        const {container} = render(<PlanPurchaseStatusNotice latest={{...base, status: 'CANCELED'}}/>);
        expect(container).toBeEmptyDOMElement();
    });

    // BR-25 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-25: offers no cancel on a purchase whose slip is waiting for review, even to a caller who may cancel', () => {
        render(<PlanPurchaseStatusNotice latest={{...base, status: 'PENDING'}} onCancel={vi.fn()}/>);
        expect(screen.queryByRole('button', {name: 'ยกเลิกรายการ'})).not.toBeInTheDocument();
    });

    // APP-18 — docs/feature/launch/phase1-sales-launch.md § 3
    it('APP-18: shows an awaiting-payment notice with the order number, deadline and a link to the order', () => {
        const expiresAt = new Date(Date.now() + 2 * 86_400_000);
        render(<PlanPurchaseStatusNotice latest={{...base, status: 'AWAITING_PAYMENT', expiresAt}} onCancel={vi.fn()}/>);

        const notice = screen.getByTestId('plan-purchase-notice');
        expect(notice).toHaveAttribute('data-status', 'AWAITING_PAYMENT');
        expect(notice).toHaveTextContent('PO000001');
        expect(screen.getByRole('link', {name: 'ไปที่ใบสั่งซื้อ'})).toHaveAttribute('href', '/settings/plan/orders/p-1');
    });

    it('APP-18 Rule F: an order returned after a rejected slip shows the reason so the owner can re-attach', () => {
        render(<PlanPurchaseStatusNotice latest={{...base, status: 'AWAITING_PAYMENT', expiresAt: new Date(Date.now() + 86_400_000), rejectReason: 'ยอดไม่ตรง'}}/>);
        expect(screen.getByTestId('plan-purchase-notice')).toHaveTextContent('ยอดไม่ตรง');
    });

    it('APP-18 Rule J: shows nothing for an expired awaiting-payment order (a new one can be issued)', () => {
        const {container} = render(<PlanPurchaseStatusNotice latest={{...base, status: 'AWAITING_PAYMENT', expiresAt: new Date(Date.now() - 1000)}}/>);
        expect(container).toBeEmptyDOMElement();
    });
});
