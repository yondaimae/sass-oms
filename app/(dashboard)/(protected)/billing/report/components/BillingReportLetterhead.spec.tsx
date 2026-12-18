// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {BillingReportLetterhead} from './BillingReportLetterhead';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';
import {ReportWorkspaceInfo} from './billingReport.export';

const WORKSPACE: ReportWorkspaceInfo = {
    name: 'Sunrise Dormitory',
    logoUrl: 'https://example.com/logo.png',
    address: '123 ถนนสุขุมวิท กรุงเทพฯ',
    phone: '02-123-4567',
    mobile: null,
};

const CYCLE_PERIOD: IResponseBillingCyclePeriod = {
    id: 'cycle-1',
    status: 'PUBLISHED',
    totalAmount: 8500,
    cycleMonth: 1,
    cycleYear: 2026,
    invoice: [],
};

describe('BillingReportLetterhead', () => {
    it('renders workspace name, address, and phone', () => {
        render(<BillingReportLetterhead workSpace={WORKSPACE} cyclePeriod={CYCLE_PERIOD}/>);
        expect(screen.getByText('Sunrise Dormitory')).toBeInTheDocument();
        expect(screen.getByText('123 ถนนสุขุมวิท กรุงเทพฯ')).toBeInTheDocument();
        expect(screen.getByText('โทร: 02-123-4567')).toBeInTheDocument();
    });

    it('renders the logo image when logoUrl is present', () => {
        render(<BillingReportLetterhead workSpace={WORKSPACE} cyclePeriod={CYCLE_PERIOD}/>);
        expect(screen.getByRole('img')).toHaveAttribute('src', WORKSPACE.logoUrl);
    });

    it('does not render a logo image when logoUrl is missing', () => {
        render(<BillingReportLetterhead workSpace={{...WORKSPACE, logoUrl: null}} cyclePeriod={CYCLE_PERIOD}/>);
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('renders the same report period label as buildReportPeriodLabel() produces', () => {
        render(<BillingReportLetterhead workSpace={WORKSPACE} cyclePeriod={CYCLE_PERIOD}/>);
        expect(screen.getByText('รายงานบิลประจำเดือน มกราคม 2026 (สถานะ: PUBLISHED)')).toBeInTheDocument();
    });

    // Rule E
    it('renders nothing when there is no workspace and no cyclePeriod', () => {
        const {container} = render(<BillingReportLetterhead workSpace={null} cyclePeriod={null}/>);
        expect(container).toBeEmptyDOMElement();
    });

    it('still renders when only cyclePeriod is available (no workspace configured yet)', () => {
        render(<BillingReportLetterhead workSpace={null} cyclePeriod={CYCLE_PERIOD}/>);
        expect(screen.getByText('รายงานบิลประจำเดือน มกราคม 2026 (สถานะ: PUBLISHED)')).toBeInTheDocument();
    });

    // Rule F — visible both on screen and when printing (not print-only)
    it('is visible on screen (not hidden by default)', () => {
        render(<BillingReportLetterhead workSpace={WORKSPACE} cyclePeriod={CYCLE_PERIOD}/>);
        const letterhead = screen.getByTestId('report-letterhead');
        expect(letterhead.className).not.toContain('hidden');
        expect(letterhead.className).toContain('flex');
    });
});
