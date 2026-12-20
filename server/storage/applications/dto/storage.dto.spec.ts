import {describe, it, expect} from 'vitest';
import {storageUploadSchema, storageDeleteSchema} from './storage.dto';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';

const file = () => new File(['x'], 'slip.png', {type: 'image/png'});

describe('storage bucket allow-list', () => {
    it('Rule I: accepts uploads and deletes for the platform slip bucket used by plan purchases', async () => {
        const upload = await storageUploadSchema.safeParseAsync({file: file(), bucket: PLATFORM_SLIP_BUCKET, folder: 'plan-purchases'});
        const del = await storageDeleteSchema.safeParseAsync({path: 'plan-purchases/ws-1/a.png', bucket: PLATFORM_SLIP_BUCKET});
        expect(upload.success).toBe(true);
        expect(del.success).toBe(true);
    });

    it('still rejects a bucket name that is not on the allow-list', async () => {
        const upload = await storageUploadSchema.safeParseAsync({file: file(), bucket: 'secret-bucket', folder: 'x'});
        expect(upload.success).toBe(false);
    });

    it('keeps the existing buckets working', async () => {
        for (const bucket of ['platFormSlip', 'workspace', 'avatars']) {
            const upload = await storageUploadSchema.safeParseAsync({file: file(), bucket, folder: 'x'});
            expect(upload.success).toBe(true);
        }
    });
});

describe('storage upload folder', () => {
    it('Rule E: rejects an upload without a folder instead of defaulting to an unlisted folder', async () => {
        const upload = await storageUploadSchema.safeParseAsync({file: file(), bucket: 'platFormSlip'});
        expect(upload.success).toBe(false);
    });
});
