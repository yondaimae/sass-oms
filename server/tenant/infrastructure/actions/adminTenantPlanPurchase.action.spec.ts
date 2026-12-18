import {describe, it, expect, vi, beforeEach} from 'vitest';
import {DomainError} from '@/server/share/domain/errors/domain.error';

// จำลอง error ที่ getPlatformAdminContext ของ platformAdmin domain โยน (tenant ห้าม import class ข้าม domain — ใช้ code/status เดียวกัน)
class NotPlatformAdminError extends DomainError {
    readonly code = 'error.platformAdmin.forbidden';

    constructor() {
        super('error.platformAdmin.forbidden', 403);
    }
}

vi.mock('server-only', () => ({}));

const getPlatformAdminContext = vi.fn();
vi.mock('@/server/share/libs/adminActionContext', () => ({
    getPlatformAdminContext: (...args: unknown[]) => getPlatformAdminContext(...args),
}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({revalidatePath: (...args: unknown[]) => revalidatePath(...args)}));

const listHandle = vi.fn();
const approveHandle = vi.fn();
const rejectHandle = vi.fn();
vi.mock('@/server/tenant/di/tenant.container', () => ({
    tenantContainer: vi.fn(() => ({
        tenantPlanPurchaseReviewListUseCase: {handle: listHandle},
        tenantPlanPurchaseApproveUseCase: {handle: approveHandle},
        tenantPlanPurchaseRejectUseCase: {handle: rejectHandle},
    })),
}));

import {adminTenantPlanPurchaseListAction} from './adminTenantPlanPurchaseList.action';
import {adminTenantPlanPurchaseApproveAction} from './adminTenantPlanPurchaseApprove.action';
import {adminTenantPlanPurchaseRejectAction} from './adminTenantPlanPurchaseReject.action';

const ADMIN = {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'};

describe('admin plan purchase actions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getPlatformAdminContext.mockResolvedValue(ADMIN);
    });

    it.each([
        ['list', () => adminTenantPlanPurchaseListAction({status: 'PENDING', skip: 0, take: 20}), listHandle],
        ['approve', () => adminTenantPlanPurchaseApproveAction({purchaseId: 'p-1'}), approveHandle],
        ['reject', () => adminTenantPlanPurchaseRejectAction({purchaseId: 'p-1', reason: 'ยอดไม่ตรง'}), rejectHandle],
    ])('Rule G: %s is guarded by the platform admin context, never the workspace one, and denies non-admins before doing anything', async (_name, call, handle) => {
        getPlatformAdminContext.mockRejectedValueOnce(new NotPlatformAdminError());

        const res = await call();

        expect(res).toMatchObject({success: false, statusCode: 403, code: 'error.platformAdmin.forbidden'});
        expect(handle).not.toHaveBeenCalled();
        expect(getAuthorizedActionContext).not.toHaveBeenCalled();
    });

    it('list clamps abusive page sizes through validation (take max 50) and never calls the use case', async () => {
        const res = await adminTenantPlanPurchaseListAction({status: 'PENDING', skip: 0, take: 500});
        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(listHandle).not.toHaveBeenCalled();
    });

    it('list forwards the validated query with the admin audit context', async () => {
        listHandle.mockResolvedValueOnce({items: [], total: 0});
        await adminTenantPlanPurchaseListAction({status: 'APPROVED', skip: 20, take: 20});
        expect(listHandle).toHaveBeenCalledWith({status: 'APPROVED', skip: 20, take: 20}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
    });

    it('approve takes the reviewer from the session, ignoring any reviewerId a client tries to send, and refreshes admin + tenant layouts', async () => {
        approveHandle.mockResolvedValueOnce({purchase: {id: 'p-1'}, currentPeriodEnd: new Date()});

        const res = await adminTenantPlanPurchaseApproveAction({purchaseId: 'p-1', reviewerId: 'spoofed'} as never);

        expect(approveHandle).toHaveBeenCalledWith({purchaseId: 'p-1', reviewerId: 'admin-1'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
        expect(res).toMatchObject({id: 'p-1'});
        expect(revalidatePath).toHaveBeenCalledWith('/admin/plan-purchases');
        expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    });

    it('Rule F: reject requires a non-blank reason at the boundary and never reaches the use case without one', async () => {
        const res = await adminTenantPlanPurchaseRejectAction({purchaseId: 'p-1', reason: '   '});
        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(rejectHandle).not.toHaveBeenCalled();
    });

    it('reject takes the reviewer from the session and refreshes admin + tenant layouts', async () => {
        rejectHandle.mockResolvedValueOnce({purchase: {id: 'p-1'}, reason: 'ยอดไม่ตรง'});

        const res = await adminTenantPlanPurchaseRejectAction({purchaseId: 'p-1', reason: '  ยอดไม่ตรง '});

        expect(rejectHandle).toHaveBeenCalledWith({purchaseId: 'p-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
        expect(res).toMatchObject({id: 'p-1'});
        expect(revalidatePath).toHaveBeenCalledWith('/admin/plan-purchases');
        expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    });

    it('does not revalidate when the use case fails (e.g. already reviewed)', async () => {
        approveHandle.mockRejectedValueOnce(new Error('boom'));
        const res = await adminTenantPlanPurchaseApproveAction({purchaseId: 'p-1'});
        expect(res).toMatchObject({success: false});
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('list accepts the CANCELED status so admins can see owner-canceled purchases', async () => {
        listHandle.mockResolvedValueOnce({items: [], total: 0});
        await adminTenantPlanPurchaseListAction({status: 'CANCELED', skip: 0, take: 20});
        expect(listHandle).toHaveBeenCalledWith({status: 'CANCELED', skip: 0, take: 20}, expect.any(String), expect.anything());
    });

    it('APP-18: list accepts the AWAITING_PAYMENT status so admins can see issued-but-unpaid orders', async () => {
        listHandle.mockResolvedValueOnce({items: [], total: 0});
        await adminTenantPlanPurchaseListAction({status: 'AWAITING_PAYMENT', skip: 0, take: 20});
        expect(listHandle).toHaveBeenCalledWith({status: 'AWAITING_PAYMENT', skip: 0, take: 20}, expect.any(String), expect.anything());
    });
});
