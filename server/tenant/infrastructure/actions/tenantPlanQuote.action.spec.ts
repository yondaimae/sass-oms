import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const quoteHandle = vi.fn();
vi.mock('@/server/tenant/di/tenant.container', () => ({
    tenantContainer: vi.fn(() => ({tenantPlanQuoteUseCase: {handle: quoteHandle}})),
}));

import {tenantPlanQuoteAction} from './tenantPlanQuote.action';

describe('tenantPlanQuoteAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'owner-1', tenantId: 'tenant-1'});
    });

    it('is a plain read — no permission required, like tenantSummaryReadAction', async () => {
        quoteHandle.mockResolvedValueOnce({planId: 'Basic'});
        await tenantPlanQuoteAction({planId: 'Basic'});
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String));
    });

    it('takes the workspace from the session, never from the client', async () => {
        quoteHandle.mockResolvedValueOnce({planId: 'Basic'});
        await tenantPlanQuoteAction({planId: 'Basic', workSpaceId: 'ws-OTHER'} as never);
        expect(quoteHandle).toHaveBeenCalledWith({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
    });

    // API hardening #2 — planId ไปลง Prisma where ตรงๆ: object อย่าง {not: ''} จะกลายเป็น filter (เลือกแผนอะไรก็ได้)
    it.each([
        ['an object (Prisma filter injection)', {not: ''}],
        ['a number', 42],
        ['an empty string', ''],
    ])('rejects a planId that is %s before reaching the use case', async (_label, planId) => {
        const res = await tenantPlanQuoteAction({planId} as never);

        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(quoteHandle).not.toHaveBeenCalled();
    });
});
