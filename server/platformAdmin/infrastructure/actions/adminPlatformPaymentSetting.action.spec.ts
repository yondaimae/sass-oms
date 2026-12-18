import {describe, it, expect, vi, beforeEach} from 'vitest';
import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2 (Rule C)
vi.mock('server-only', () => ({}));

const getPlatformAdminContext = vi.fn();
vi.mock('@/server/share/libs/adminActionContext', () => ({
    getPlatformAdminContext: (...args: unknown[]) => getPlatformAdminContext(...args),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({revalidatePath: (...args: unknown[]) => revalidatePath(...args)}));

const readHandle = vi.fn();
const updateHandle = vi.fn();
vi.mock('@/server/platformAdmin/di/platformAdmin.container', () => ({
    platformAdminContainer: vi.fn(() => ({
        platformPaymentSettingReadUseCase: {handle: readHandle},
        platformPaymentSettingUpdateUseCase: {handle: updateHandle},
    })),
}));

import {adminPlatformPaymentSettingReadAction} from './adminPlatformPaymentSettingRead.action';
import {adminPlatformPaymentSettingUpdateAction} from './adminPlatformPaymentSettingUpdate.action';

const CTX = {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'};
const FORM = {accountName: 'บริษัท ตัวอย่าง', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0', promptPayId: '0800000000', lineOaUrl: '', sellerBrandName: '', sellerLegalName: '', sellerAddress: '', sellerEmail: '', sellerLineId: ''};

describe('admin platform payment setting actions', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule C: non platform-admin cannot read the payment setting', async () => {
        getPlatformAdminContext.mockRejectedValueOnce(new NotPlatformAdminError());

        expect(await adminPlatformPaymentSettingReadAction()).toMatchObject({success: false, statusCode: 403});
        expect(readHandle).not.toHaveBeenCalled();
    });

    it('Rule C: non platform-admin cannot update the payment setting', async () => {
        getPlatformAdminContext.mockRejectedValueOnce(new NotPlatformAdminError());

        expect(await adminPlatformPaymentSettingUpdateAction(FORM)).toMatchObject({success: false, statusCode: 403});
        expect(updateHandle).not.toHaveBeenCalled();
    });

    it('a platform admin reads the setting', async () => {
        getPlatformAdminContext.mockResolvedValueOnce(CTX);
        readHandle.mockResolvedValueOnce(null);

        expect(await adminPlatformPaymentSettingReadAction()).toEqual({setting: null});
        expect(readHandle).toHaveBeenCalledWith(expect.any(String), CTX);
    });

    it('a platform admin update records the admin as actor and refreshes both admin and customer pages', async () => {
        getPlatformAdminContext.mockResolvedValueOnce(CTX);
        updateHandle.mockResolvedValueOnce({changedFields: ['promptPayId']});

        expect(await adminPlatformPaymentSettingUpdateAction(FORM)).toEqual({changedFields: ['promptPayId']});
        expect(updateHandle).toHaveBeenCalledWith({...FORM, actorId: 'admin-1'}, expect.any(String), CTX);
        expect(revalidatePath).toHaveBeenCalledWith('/admin/payment-settings');
        expect(revalidatePath).toHaveBeenCalledWith('/settings/plan');
    });

    it('rejects an invalid PromptPay before reaching the use case', async () => {
        getPlatformAdminContext.mockResolvedValueOnce(CTX);

        expect(await adminPlatformPaymentSettingUpdateAction({...FORM, promptPayId: '123'})).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(updateHandle).not.toHaveBeenCalled();
    });
});
