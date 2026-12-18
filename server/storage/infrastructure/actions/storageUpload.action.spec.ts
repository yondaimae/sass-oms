import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const uploadHandle = vi.fn();
vi.mock('@/server/storage/di/storage.container', () => ({
    storageContainer: vi.fn(() => ({storageUploadUseCase: {handle: uploadHandle}})),
}));

import {storageUploadAction} from './storageUpload.action';

const file = new File(['x'], 'a.png', {type: 'image/png'});

// สมาชิกของ workspace ไม่ได้แตะไฟล์ของทุก feature ได้ — permission ต่อ folder ดู docs/fix/storage/storage-action-permission.md
describe('storageUploadAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1', workSpaceId: 'ws-1'});
        uploadHandle.mockResolvedValue({path: 'logos/ws-1/a.png'});
    });

    it.each([
        ['workspace', 'logos', 'change_setting'],
        ['workspace', 'payment-method', 'change_setting'],
        ['slips', 'payments', 'change_billing'],
        ['platFormSlip', 'plan-purchases', 'purchase_plan'],
    ])('authorizes %s/%s with %s', async (bucket, folder, permission) => {
        await storageUploadAction({file, bucket, folder});

        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), permission);
        expect(uploadHandle).toHaveBeenCalledWith(
            expect.objectContaining({bucket, folder, workSpaceId: 'ws-1', actorId: 'actor-1'}),
            expect.any(String),
            {ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1'},
        );
    });

    it('authorizes an avatar upload as a member without a permission', async () => {
        await storageUploadAction({file, bucket: 'avatars', folder: 'avatars'});

        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), undefined);
        expect(uploadHandle).toHaveBeenCalled();
    });

    it('rejects an unknown bucket/folder before authorizing or uploading', async () => {
        const res = await storageUploadAction({file, bucket: 'workspace', folder: 'logos/ws-2'});

        expect(res).toMatchObject({success: false, code: 'error.storage.accessDenied'});
        expect(getAuthorizedActionContext).not.toHaveBeenCalled();
        expect(uploadHandle).not.toHaveBeenCalled();
    });

    it('does not upload when the caller lacks the permission', async () => {
        getAuthorizedActionContext.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {statusCode: 403}));

        const res = await storageUploadAction({file, bucket: 'workspace', folder: 'payment-method'});

        expect(res).toMatchObject({success: false});
        expect(uploadHandle).not.toHaveBeenCalled();
    });
});
