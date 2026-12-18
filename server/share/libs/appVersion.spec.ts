import {describe, it, expect} from 'vitest';
import {readAppVersion} from './appVersion';

// เวอร์ชันในแอปต้องตรงกับ label ของ image ที่ `make version` แสดง (org.opencontainers.image.version/revision) — CI ส่งค่าเดียวกันเป็น
// build-arg (APP_VERSION/APP_REVISION) ดู architecture/appVersion.spec.ts
describe('readAppVersion', () => {
    it('shows "dev" for local/dev builds that have no APP_VERSION', () => {
        expect(readAppVersion({})).toEqual({label: 'dev', revision: null});
        expect(readAppVersion({APP_VERSION: '  ', APP_REVISION: ''})).toEqual({label: 'dev', revision: null});
    });

    it('shows v<version> for a release image (label is X.Y.Z without the v)', () => {
        expect(readAppVersion({APP_VERSION: '0.7.0'}).label).toBe('v0.7.0');
    });

    it('does not double the v when the version already has one', () => {
        expect(readAppVersion({APP_VERSION: 'v0.7.0'}).label).toBe('v0.7.0');
    });

    it('shows a non-release version (sha-xxxxxxx from a manual CI run) as is', () => {
        expect(readAppVersion({APP_VERSION: 'sha-0165424'}).label).toBe('sha-0165424');
    });

    it('shortens the revision to 7 characters for display', () => {
        expect(readAppVersion({APP_VERSION: '0.7.0', APP_REVISION: '01654244ba0e1234567890abcdef1234567890ab'}).revision).toBe('0165424');
    });
});
