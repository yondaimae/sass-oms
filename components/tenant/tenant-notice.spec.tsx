// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {TenantNotice} from './tenant-notice';

let mockPathname = '/rooms';
vi.mock('next/navigation', () => ({
    usePathname: () => mockPathname,
}));

afterEach(() => {
    cleanup();
    mockPathname = '/rooms';
});

describe('TenantNotice', () => {
    it('Rule B: renders nothing when there is no notice', () => {
        const {container} = render(<TenantNotice notice={null} canPurchasePlan={true}/>);
        expect(container).toBeEmptyDOMElement();
    });

    it('Rule A: renders a destructive expired notice that says data is read-only', () => {
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveAttribute('data-notice-type', 'EXPIRED');
        expect(notice).toHaveTextContent('แผนการใช้งานหมดอายุแล้ว');
        expect(notice).toHaveTextContent('เพิ่ม/แก้ไขข้อมูลไม่ได้');
    });

    // K13 — docs/fix/tenant/k13-renew-over-quota.md
    it('K13 Rule E: the expired notice says rooms, workspaces and members can still be deleted', () => {
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveTextContent('ลบห้อง หอ หรือผู้ใช้ได้');
        expect(notice).not.toHaveTextContent('เพิ่ม/แก้ไข/ลบ');
    });

    it('K13 Rule E: the grace notice no longer says deleting will be blocked', () => {
        render(<TenantNotice notice={{type: 'PAST_DUE', graceDaysLeft: 2}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveTextContent('ลบห้อง หอ หรือผู้ใช้ได้');
        expect(notice).not.toHaveTextContent('เพิ่ม/แก้ไข/ลบ');
    });

    it('Rule G: renders a trial-ending warning with the number of days left', () => {
        render(<TenantNotice notice={{type: 'TRIAL_ENDING', daysLeft: 2}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveAttribute('data-notice-type', 'TRIAL_ENDING');
        expect(notice).toHaveTextContent('เหลืออีก 2 วัน');
    });

    it('Rule D: links to /settings/plan for a user who can purchase a plan', () => {
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={true}/>);
        expect(screen.getByRole('link', {name: /ต่ออายุแผน/})).toHaveAttribute('href', '/settings/plan');
    });

    it('Rule D: tells a user without purchase_plan to contact the owner, with no link', () => {
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={false}/>);
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.getByTestId('tenant-notice')).toHaveTextContent('ติดต่อเจ้าของหอพัก');
    });

    it('Rule D: hides the link when the user is already on /settings/plan', () => {
        mockPathname = '/settings/plan';
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={true}/>);
        expect(screen.getByTestId('tenant-notice')).toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('Rule F: is hidden when printing', () => {
        render(<TenantNotice notice={{type: 'EXPIRED'}} canPurchasePlan={true}/>);
        expect(screen.getByTestId('tenant-notice').className).toContain('print:hidden');
    });

    it('Rule B: renders a plan-ending warning for a paid plan with the days left', () => {
        render(<TenantNotice notice={{type: 'PLAN_ENDING', daysLeft: 2}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveAttribute('data-notice-type', 'PLAN_ENDING');
        expect(notice).toHaveTextContent('จะสิ้นสุดในอีก 2 วัน');
        expect(screen.getByRole('link', {name: /ต่ออายุแผน/})).toHaveAttribute('href', '/settings/plan');
    });

    it('Rule C: renders a grace-period notice saying how many days remain before changes are blocked', () => {
        render(<TenantNotice notice={{type: 'PAST_DUE', graceDaysLeft: 2}} canPurchasePlan={true}/>);
        const notice = screen.getByTestId('tenant-notice');
        expect(notice).toHaveAttribute('data-notice-type', 'PAST_DUE');
        expect(notice).toHaveTextContent('ใช้งานได้ต่ออีก 2 วัน');
        expect(screen.getByRole('link', {name: /ต่ออายุแผน/})).toBeInTheDocument();
    });

    it('Rule D: plan-ending / grace notices tell users without purchase_plan to contact the owner', () => {
        render(<TenantNotice notice={{type: 'PAST_DUE', graceDaysLeft: 2}} canPurchasePlan={false}/>);
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.getByTestId('tenant-notice')).toHaveTextContent('ติดต่อเจ้าของหอพัก');
    });
});
