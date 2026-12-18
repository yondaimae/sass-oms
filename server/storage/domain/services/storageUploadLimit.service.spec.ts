import {describe, it, expect} from 'vitest';
import {ALLOWED_STORAGE_BUCKETS, PLATFORM_SLIP_BUCKET, SLIP_BUCKET} from '@/server/share/constants/storageBuckets';
import {
    MAX_UPLOADS_PER_WINDOW_BY_BUCKET,
    STORAGE_OBJECT_RETENTION_DAYS,
    UPLOAD_LIMIT_WINDOW_MINUTES,
    isUploadLimitReached,
} from './storageUploadLimit.service';

// A6 — จำกัดจำนวนอัปโหลดต่อผู้ใช้ต่อ bucket (docs/fix/security/slip-upload-abuse.md)
describe('upload limits', () => {
    it('Rule F: every bucket the server accepts has an upload limit', () => {
        expect(ALLOWED_STORAGE_BUCKETS.filter((bucket) => MAX_UPLOADS_PER_WINDOW_BY_BUCKET[bucket] === undefined)).toEqual([]);
    });

    it('Rule F: a plan slip is limited tightly, a rent slip loosely enough for confirming a whole building in one sitting', () => {
        expect(MAX_UPLOADS_PER_WINDOW_BY_BUCKET[PLATFORM_SLIP_BUCKET]).toBe(10);
        expect(MAX_UPLOADS_PER_WINDOW_BY_BUCKET[SLIP_BUCKET]).toBe(300);
        expect(UPLOAD_LIMIT_WINDOW_MINUTES).toBe(60);
    });

    it('Rule F: the limit is reached at the cap, not one past it', () => {
        expect(isUploadLimitReached(PLATFORM_SLIP_BUCKET, 9)).toBe(false);
        expect(isUploadLimitReached(PLATFORM_SLIP_BUCKET, 10)).toBe(true);
    });

    it('Rule F: an unknown bucket is always limited (fail closed)', () => {
        expect(isUploadLimitReached('other', 0)).toBe(true);
    });

    it('records outlive the rate-limit window', () => {
        expect(STORAGE_OBJECT_RETENTION_DAYS * 24 * 60).toBeGreaterThan(UPLOAD_LIMIT_WINDOW_MINUTES);
    });
});
