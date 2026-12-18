// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('next/navigation', () => ({notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
})}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseRead.action', () => ({tenantPlanPurchaseReadAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action', () => ({tenantPlanPurchaseSlipReadAction: vi.fn()}));
vi.mock('./order-page-client', () => ({OrderPageClient: () => null}));

import {tenantPlanPurchaseReadAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseRead.action';
import {tenantPlanPurchaseSlipReadAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action';
import PlanOrderPage from './page';

// APP-18 — หน้าใบสั่งซื้อ: ใบที่รอตรวจสอบแสดงสลิปที่แนบไว้ (sign ฝั่ง server ตอนเปิดหน้า)
const readResult = (status: string, hasSlip: boolean) => ({order: {id: 'order-1', status, hasSlip}, paymentChannel: null});
const element = (id = 'order-1') => PlanOrderPage({params: Promise.resolve({id})});

describe('PlanOrderPage', () => {
    beforeEach(() => vi.clearAllMocks());

    it('signs the attached slip of an order waiting for review and hands the url to the client', async () => {
        vi.mocked(tenantPlanPurchaseReadAction).mockResolvedValue(readResult('PENDING', true) as never);
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockResolvedValue({signedUrl: 'https://signed/slip.png'});

        const tree = await element();

        expect(tenantPlanPurchaseSlipReadAction).toHaveBeenCalledWith({purchaseId: 'order-1'});
        expect(tree.props).toMatchObject({slipUrl: 'https://signed/slip.png'});
    });

    it('also signs the slip of an approved order (kept as proof of payment)', async () => {
        vi.mocked(tenantPlanPurchaseReadAction).mockResolvedValue(readResult('APPROVED', true) as never);
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockResolvedValue({signedUrl: 'https://signed/slip.png'});

        const tree = await element();

        expect(tenantPlanPurchaseSlipReadAction).toHaveBeenCalledWith({purchaseId: 'order-1'});
        expect(tree.props).toMatchObject({slipUrl: 'https://signed/slip.png'});
    });

    it('does not sign anything for an order still awaiting payment (no slip to review yet)', async () => {
        vi.mocked(tenantPlanPurchaseReadAction).mockResolvedValue(readResult('AWAITING_PAYMENT', false) as never);

        const tree = await element();

        expect(tenantPlanPurchaseSlipReadAction).not.toHaveBeenCalled();
        expect(tree.props).toMatchObject({slipUrl: null});
    });

    it('still opens the order when the slip cannot be signed', async () => {
        vi.mocked(tenantPlanPurchaseReadAction).mockResolvedValue(readResult('PENDING', true) as never);
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockResolvedValue({success: false, code: 'x', statusCode: 500, message: 'boom'});

        const tree = await element();

        expect(tree.props).toMatchObject({slipUrl: null, order: {id: 'order-1'}});
    });

    it('returns 404 for an order that is not found in this tenant', async () => {
        vi.mocked(tenantPlanPurchaseReadAction).mockResolvedValue({success: false, code: 'nf', statusCode: 404, message: 'x'});
        await expect(element()).rejects.toThrow('NEXT_NOT_FOUND');
    });
});
