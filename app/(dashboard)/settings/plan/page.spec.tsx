import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('@/server/tenant/infrastructure/actions/tenantPlanList.action', () => ({tenantPlanListAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantSummaryRead.action', () => ({tenantSummaryReadAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseLatestRead.action', () => ({tenantPlanPurchaseLatestReadAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanQuote.action', () => ({tenantPlanQuoteAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action', () => ({tenantPlanPurchaseHistoryListAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantSupportContactRead.action', () => ({tenantSupportContactReadAction: vi.fn()}));
vi.mock('./plan-page-client', () => ({PlanPageClient: () => null}));

import {tenantPlanListAction} from '@/server/tenant/infrastructure/actions/tenantPlanList.action';
import {tenantSummaryReadAction} from '@/server/tenant/infrastructure/actions/tenantSummaryRead.action';
import {tenantPlanPurchaseLatestReadAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseLatestRead.action';
import {tenantPlanQuoteAction} from '@/server/tenant/infrastructure/actions/tenantPlanQuote.action';
import {tenantPlanPurchaseHistoryListAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action';
import {tenantSupportContactReadAction} from '@/server/tenant/infrastructure/actions/tenantSupportContactRead.action';
import PlanPage from './page';

const plans = [
    {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30, limits: {rooms: 10, workspaces: 1, users: 3}},
    {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30, limits: {rooms: 20, workspaces: 1, users: 3}},
];
const summary = {planId: 'Basic', planName: 'Basic', status: 'ACTIVE', effectiveStatus: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: null};
const latest = {id: 'p-1', status: 'PENDING', planName: 'Starter', rejectReason: null, createdAt: new Date()};
const error = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'};
const quote = (kind: string) => ({allowed: true, kind, amountDue: 100, creditAmount: 0, remainingDays: 0, newPeriodDays: 30});

const history = {items: [{id: 'p-1'}], total: 1};

const propsOf = async () => (await PlanPage()).props;

describe('PlanPage (server component)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(tenantSummaryReadAction).mockResolvedValue(summary as never);
        vi.mocked(tenantPlanListAction).mockResolvedValue(plans as never);
        vi.mocked(tenantPlanPurchaseLatestReadAction).mockResolvedValue(latest as never);
        vi.mocked(tenantPlanPurchaseHistoryListAction).mockResolvedValue(history as never);
        vi.mocked(tenantSupportContactReadAction).mockResolvedValue({lineOaUrl: 'https://lin.ee/x'});
        vi.mocked(tenantPlanQuoteAction).mockImplementation(async ({planId}: { planId: string }) =>
            ({planId, quote: quote(planId === 'Basic' ? 'RENEWAL' : 'UPGRADE')}) as never);
    });

    it('loads summary, plans, latest purchase and one quote per plan on the server', async () => {
        const props = await propsOf();

        expect(props.summary).toBe(summary);
        expect(props.plans).toBe(plans);
        expect(props.latestPurchase).toBe(latest);
        expect(props.quotes).toEqual({Basic: quote('RENEWAL'), Starter: quote('UPGRADE')});
        expect(tenantPlanQuoteAction).toHaveBeenCalledTimes(2);
    });

    it('omits a plan whose quote failed so the client falls back to fail-open', async () => {
        vi.mocked(tenantPlanQuoteAction).mockImplementation(async ({planId}: { planId: string }) =>
            (planId === 'Starter' ? error : {planId, quote: quote('RENEWAL')}) as never);

        expect((await propsOf()).quotes).toEqual({Basic: quote('RENEWAL')});
    });

    it('degrades to empty values when a read fails instead of crashing the page', async () => {
        vi.mocked(tenantSummaryReadAction).mockResolvedValue(error as never);
        vi.mocked(tenantPlanListAction).mockResolvedValue(error as never);
        vi.mocked(tenantPlanPurchaseLatestReadAction).mockResolvedValue(error as never);

        const props = await propsOf();
        expect(props.summary).toBeNull();
        expect(props.plans).toEqual([]);
        expect(props.latestPurchase).toBeNull();
        expect(props.quotes).toEqual({});
        expect(tenantPlanQuoteAction).not.toHaveBeenCalled();
    });

    it('passes the support LINE OA link to the client, or null when it cannot be read', async () => {
        expect((await propsOf()).lineOaUrl).toBe('https://lin.ee/x');
        vi.mocked(tenantSupportContactReadAction).mockResolvedValue(error as never);
        expect((await propsOf()).lineOaUrl).toBeNull();
    });

    it('loads the first page of purchase history on the server', async () => {
        const props = await propsOf();
        expect(tenantPlanPurchaseHistoryListAction).toHaveBeenCalledWith({});
        expect(props.initialHistory).toBe(history);
    });

    it('Rule H: passes no history when the caller may not see it (action refused)', async () => {
        vi.mocked(tenantPlanPurchaseHistoryListAction).mockResolvedValue(
            {success: false, code: 'FORBIDDEN', statusCode: 403, message: 'forbidden'} as never,
        );
        expect((await propsOf()).initialHistory).toBeNull();
    });

    // APP-18 (D2) — วันสิ้นสุดโดยประมาณมากับ quote ของแต่ละแผน แสดงในหน้ายืนยันราคา
    it('passes the estimated period end of each plan quote to the client', async () => {
        const end = new Date('2026-11-20T00:00:00.000Z');
        vi.mocked(tenantPlanQuoteAction).mockImplementation(async ({planId}: { planId: string }) =>
            ({planId, quote: quote('UPGRADE'), estimatedPeriodEnd: planId === 'Starter' ? end : null}) as never);

        expect((await propsOf()).estimatedPeriodEnds).toEqual({Basic: null, Starter: end});
    });
});
