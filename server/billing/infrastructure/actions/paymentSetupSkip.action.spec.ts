import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const skipHandle = vi.fn();
vi.mock('@/server/billing/di/paymentMethod.container', () => ({
    paymentMethodContainer: vi.fn(() => ({paymentSetupSkipUseCase: {handle: skipHandle}})),
}));

import {revalidatePath} from 'next/cache';
import {paymentSetupSkipAction} from './paymentSetupSkip.action';

// K9-1 — workspace/actor มาจาก context เสมอ ไม่รับ input จาก client (เหมือน commonExpenseNotCollectedSetAction)
describe('paymentSetupSkipAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1'});
        skipHandle.mockResolvedValue(undefined);
    });

    it('requires the add_setting permission', async () => {
        await paymentSetupSkipAction();
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'add_setting');
    });

    it('skips for the caller workspace and actor, then revalidates the settings layout', async () => {
        await paymentSetupSkipAction();
        expect(skipHandle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', actorId: 'actor-1'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1'},
        );
        expect(revalidatePath).toHaveBeenCalledWith('/settings', 'layout');
    });

    it('returns a mapped error and does not skip when authorization fails', async () => {
        getAuthorizedActionContext.mockRejectedValueOnce(new Error('denied'));
        const result = await paymentSetupSkipAction();
        expect(skipHandle).not.toHaveBeenCalled();
        expect(result).toMatchObject({success: false});
    });
});
