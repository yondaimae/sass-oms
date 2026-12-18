import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({revalidatePath: (...args: unknown[]) => revalidatePath(...args)}));

const purchaseHandle = vi.fn();
const attachHandle = vi.fn();
const readHandle = vi.fn();
const storageDelete = vi.fn();
const latestHandle = vi.fn();
vi.mock('@/server/tenant/di/tenant.container', () => ({
    tenantContainer: vi.fn(() => ({
        tenantPlanPurchaseUseCase: {handle: purchaseHandle},
        tenantPlanPurchaseSlipAttachUseCase: {handle: attachHandle},
        tenantPlanPurchaseReadUseCase: {handle: readHandle},
        tenantPlanPurchaseLatestReadUseCase: {handle: latestHandle},
        storageRepository: {delete: (...args: unknown[]) => storageDelete(...args)},
    })),
}));

import {tenantPlanPurchaseAction} from './tenantPlanPurchase.action';
import {tenantPlanPurchaseLatestReadAction} from './tenantPlanPurchaseLatestRead.action';
import {tenantPlanPurchaseSlipAttachAction} from './tenantPlanPurchaseSlipAttach.action';
import {tenantPlanPurchaseReadAction} from './tenantPlanPurchaseRead.action';

const CTX = {ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'owner-1', tenantId: 'tenant-1'};

describe('tenantPlanPurchaseAction (issue order — APP-18)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue(CTX);
    });

    it('is gated by the purchase_plan permission', async () => {
        purchaseHandle.mockResolvedValueOnce({id: 'p-1', tenantId: 't-1', orderNo: 'PO000001'});
        await tenantPlanPurchaseAction({planId: 'Basic'});
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'purchase_plan');
    });

    it('takes the workspace/actor from the session, sends no slip, and returns the new order id', async () => {
        purchaseHandle.mockResolvedValueOnce({id: 'p-1', tenantId: 't-1', orderNo: 'PO000001'});

        const res = await tenantPlanPurchaseAction({planId: 'Basic', workSpaceId: 'ws-OTHER', amount: 1} as never);

        expect(purchaseHandle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic', actorId: 'owner-1'},
            expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'},
        );
        expect(res).toEqual({id: 'p-1', orderNo: 'PO000001'});
        expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    });
});

describe('tenantPlanPurchaseSlipAttachAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue(CTX);
        storageDelete.mockResolvedValue(undefined);
    });

    it('Rule I: is gated by purchase_plan, takes the workspace from the session and ignores any bucket sent by the client', async () => {
        attachHandle.mockResolvedValueOnce({id: 'p-1', tenantId: 't-1', orderNo: 'PO000001'});

        const res = await tenantPlanPurchaseSlipAttachAction({
            purchaseId: 'p-1', slipPath: 'plan-purchases/ws-1/a.png', note: 'โอนแล้ว', bucket: 'slips', workSpaceId: 'ws-OTHER',
        } as never);

        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'purchase_plan');
        expect(attachHandle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', purchaseId: 'p-1', slipUrl: 'plan-purchases/ws-1/a.png', note: 'โอนแล้ว', actorId: 'owner-1'},
            expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'},
        );
        expect(res).toEqual({id: 'p-1'});
        expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    });

    // security review #1 — เดิม action ลบทุก path ที่ client ส่งมาเมื่อแนบไม่สำเร็จ (รวม path ของคนอื่น/หลักฐานใบเก่า)
    // ตอนนี้ orchestrator เป็นคนลบเอง หลังผ่านเช็คเจ้าของ path และเฉพาะไฟล์ที่ไม่มีใบไหนอ้างถึง
    it('never deletes the client-supplied path itself when the attach is refused', async () => {
        attachHandle.mockRejectedValueOnce(new Error('expired'));

        const res = await tenantPlanPurchaseSlipAttachAction({purchaseId: 'p-1', slipPath: 'plan-purchases/ws-OTHER/a.png'});

        expect(res).toMatchObject({success: false});
        expect(storageDelete).not.toHaveBeenCalled();
    });
});

describe('tenantPlanPurchaseReadAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue(CTX);
    });

    it('reads an order of the session workspace, gated by purchase_plan', async () => {
        readHandle.mockResolvedValueOnce({order: {id: 'p-1'}, paymentChannel: null});

        const res = await tenantPlanPurchaseReadAction({purchaseId: 'p-1'});

        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'purchase_plan');
        expect(readHandle).toHaveBeenCalledWith({workSpaceId: 'ws-1', purchaseId: 'p-1'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
        expect(res).toEqual({order: {id: 'p-1'}, paymentChannel: null});
    });
});

describe('tenantPlanPurchaseLatestReadAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue(CTX);
    });

    it('reads the latest purchase of the session workspace without requiring purchase_plan (any role may see the status)', async () => {
        latestHandle.mockResolvedValueOnce({id: 'p-1', status: 'PENDING'});
        const res = await tenantPlanPurchaseLatestReadAction();
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String));
        expect(latestHandle).toHaveBeenCalledWith('ws-1', expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
        expect(res).toEqual({id: 'p-1', status: 'PENDING'});
    });
});
