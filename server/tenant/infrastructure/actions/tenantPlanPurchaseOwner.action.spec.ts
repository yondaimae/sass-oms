import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({revalidatePath: (...args: unknown[]) => revalidatePath(...args)}));

const cancelHandle = vi.fn();
const historyHandle = vi.fn();
const slipHandle = vi.fn();
vi.mock('@/server/tenant/di/tenant.container', () => ({
    tenantContainer: vi.fn(() => ({
        tenantPlanPurchaseCancelUseCase: {handle: cancelHandle},
        tenantPlanPurchaseHistoryListUseCase: {handle: historyHandle},
        tenantPlanPurchaseSlipReadUseCase: {handle: slipHandle},
    })),
}));

import {tenantPlanPurchaseCancelAction} from './tenantPlanPurchaseCancel.action';
import {tenantPlanPurchaseHistoryListAction} from './tenantPlanPurchaseHistoryList.action';
import {tenantPlanPurchaseSlipReadAction} from './tenantPlanPurchaseSlipRead.action';

const CTX = {ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'owner-1'};
const AUDIT = {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'};

describe('owner plan purchase actions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue(CTX);
    });

    it.each([
        ['cancel', () => tenantPlanPurchaseCancelAction({purchaseId: 'p-1'})],
        ['history', () => tenantPlanPurchaseHistoryListAction({})],
        ['slip read', () => tenantPlanPurchaseSlipReadAction({purchaseId: 'p-1'})],
    ])('Rule H: %s is gated by the purchase_plan permission', async (_name, call) => {
        await call();
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'purchase_plan');
    });

    it.each([
        ['cancel', () => tenantPlanPurchaseCancelAction({purchaseId: 'p-1'})],
        ['history', () => tenantPlanPurchaseHistoryListAction({})],
        ['slip read', () => tenantPlanPurchaseSlipReadAction({purchaseId: 'p-1'})],
    ])('Rule H: %s runs nothing when the caller lacks the permission', async (_name, call) => {
        getAuthorizedActionContext.mockRejectedValueOnce(new Error('forbidden'));
        const res = await call();
        expect(res).toMatchObject({success: false});
        expect(cancelHandle).not.toHaveBeenCalled();
        expect(historyHandle).not.toHaveBeenCalled();
        expect(slipHandle).not.toHaveBeenCalled();
    });

    it('Rule C: cancel takes the workspace and actor from the session, not the client, and revalidates the layout', async () => {
        cancelHandle.mockResolvedValueOnce({id: 'p-1', planName: 'Basic'});

        const res = await tenantPlanPurchaseCancelAction({purchaseId: 'p-1', workSpaceId: 'ws-OTHER'} as never);

        expect(cancelHandle).toHaveBeenCalledWith({workSpaceId: 'ws-1', purchaseId: 'p-1', actorId: 'owner-1'}, expect.any(String), AUDIT);
        expect(res).toEqual({id: 'p-1'});
        expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    });

    it('cancel rejects an empty purchase id without calling the use case', async () => {
        const res = await tenantPlanPurchaseCancelAction({purchaseId: ''});
        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(cancelHandle).not.toHaveBeenCalled();
    });

    it('history defaults to the first page of 10 for the session workspace', async () => {
        historyHandle.mockResolvedValueOnce({items: [], total: 0});

        const res = await tenantPlanPurchaseHistoryListAction({});

        expect(historyHandle).toHaveBeenCalledWith({workSpaceId: 'ws-1', skip: 0, take: 10}, expect.any(String), AUDIT);
        expect(res).toEqual({items: [], total: 0});
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('history refuses a page larger than 50', async () => {
        const res = await tenantPlanPurchaseHistoryListAction({take: 51});
        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
    });

    it('Rule I: slip read passes only the purchase id + session workspace and returns the signed url', async () => {
        slipHandle.mockResolvedValueOnce({signedUrl: 'https://signed/a.png'});

        const res = await tenantPlanPurchaseSlipReadAction({purchaseId: 'p-1', slipPath: 'other/tenant.png'} as never);

        expect(slipHandle).toHaveBeenCalledWith({workSpaceId: 'ws-1', purchaseId: 'p-1'}, expect.any(String), AUDIT);
        expect(res).toEqual({signedUrl: 'https://signed/a.png'});
    });
});
