import {describe, it, expect} from 'vitest';
import {isOwnedStoragePath} from './storagePath';

// Rule A — path ใหม่ต้องอยู่ใน namespace ของเจ้าของเท่านั้น (`${folder}/${scopeId}/<ไฟล์>` ตาม
// StorageSupabaseRepository.upload) ดู docs/fix/storage/storage-path-ownership.md
describe('isOwnedStoragePath', () => {
    it('accepts a path under the owner folder and scope', () => {
        expect(isOwnedStoragePath('logos/ws-1/1700000000-abc.png', 'logos', 'ws-1')).toBe(true);
    });

    it('rejects a path under another workspace or user scope', () => {
        expect(isOwnedStoragePath('logos/ws-OTHER/1700000000-abc.png', 'logos', 'ws-1')).toBe(false);
    });

    it('rejects a path whose scope id appears in a later segment instead of right after the folder', () => {
        expect(isOwnedStoragePath('logos/ws-OTHER/ws-1/a.png', 'logos', 'ws-1')).toBe(false);
    });

    it('rejects a path containing ".." even if it starts with the owner prefix', () => {
        expect(isOwnedStoragePath('logos/ws-1/../../logos/ws-OTHER/a.png', 'logos', 'ws-1')).toBe(false);
    });

    it('rejects the bare prefix with no file name', () => {
        expect(isOwnedStoragePath('logos/ws-1/', 'logos', 'ws-1')).toBe(false);
    });

    it('rejects a path in the right scope but the wrong folder', () => {
        expect(isOwnedStoragePath('logos/ws-1/a.png', 'payment-method', 'ws-1')).toBe(false);
    });

    it('rejects a legacy path that has no scope segment', () => {
        expect(isOwnedStoragePath('logos/1700000000-abc.png', 'logos', 'ws-1')).toBe(false);
    });

    it('rejects when the scope id is empty', () => {
        expect(isOwnedStoragePath('logos//a.png', 'logos', '')).toBe(false);
    });
});
