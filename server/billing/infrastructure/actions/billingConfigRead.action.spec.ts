import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const readHandle = vi.fn();
vi.mock('@/server/billing/di/billingConfig.container', () => ({
    BillingConfigContainer: vi.fn(() => ({billingConfigReadUseCase: {handle: readHandle}})),
}));

import {billingConfigReadAction} from './billingConfigRead.action';

// C4 (docs/fix/architecture/ddd-boundaries-lint-gaps.md) — ใช้ getAuthorizedActionContext แทน authorizedHelper ตรงๆ
// จึงได้ setAuditContext() และไม่ต้อง import auth ข้าม domain
describe('billingConfigReadAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1'});
        readHandle.mockResolvedValue({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
    });

    it('authorizes through the shared action context without a permission (shared by Dashboard and Meter)', async () => {
        await billingConfigReadAction();
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String));
    });

    it('reads the billing config of the caller workspace', async () => {
        const result = await billingConfigReadAction();
        expect(readHandle).toHaveBeenCalledWith('ws-1', expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1'});
        expect(result).toEqual({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
    });
});
