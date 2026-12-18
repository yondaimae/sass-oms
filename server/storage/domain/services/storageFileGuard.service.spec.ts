import {describe, it, expect} from 'vitest';
import {assertUploadableImage, detectImageType, MAX_UPLOAD_BYTES_BY_FOLDER} from './storageFileGuard.service';
import {StorageFileTooLargeError, StorageFileTypeNotAllowedError} from '@/server/storage/domain/errors/storage.error';

// B1 — server ตรวจชนิดจาก byte จริงของไฟล์และจำกัดขนาด ไม่เชื่อชื่อ/ชนิดที่ client อ้าง ดู docs/fix/security/b1-b3-hardening.md
const bytes = (...values: (number | string)[]) => new Uint8Array(values.flatMap((v) => typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v]));
const MB = 1024 * 1024;
const REAL: Record<string, Uint8Array> = {
    jpeg: bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 'JFIF'),
    png: bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d),
    webp: bytes('RIFF', 0x24, 0, 0, 0, 'WEBPVP8 '),
    gif: bytes('GIF89a', 1, 0, 1, 0),
    heic: bytes(0, 0, 0, 0x18, 'ftypheic', 0, 0, 0, 0),
};
const file = (content: Uint8Array, name = 'photo.png', type = 'image/png', size?: number) => {
    const padded = size && size > content.length ? new Uint8Array(size) : new Uint8Array(content.length);
    padded.set(content);
    return new File([padded], name, {type});
};

describe('storage file guard', () => {
    it.each(Object.keys(REAL))('Rule A: accepts a real %s image', async (kind) => {
        const detected = await assertUploadableImage(file(REAL[kind]), 'logos');
        expect(detected.ext).toBe(kind === 'jpeg' ? 'jpg' : kind);
        expect(detected.mime).toBe(`image/${kind}`);
    });

    it('Rule A: rejects an HTML file even when the client calls it image/png', async () => {
        await expect(assertUploadableImage(file(bytes('<!doctype html><script>'), 'pay.png', 'image/png'), 'payments'))
            .rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
    });

    it('Rule A: rejects an SVG image, which can carry scripts', async () => {
        await expect(assertUploadableImage(file(bytes('<svg xmlns="http://www.w3.org/2000/svg">'), 'x.svg', 'image/svg+xml'), 'logos'))
            .rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
    });

    it('Rule A: rejects a PDF', async () => {
        await expect(assertUploadableImage(file(bytes('%PDF-1.7'), 'slip.pdf', 'application/pdf'), 'payments'))
            .rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
    });

    it('Rule A: rejects an empty file', async () => {
        await expect(assertUploadableImage(file(new Uint8Array(0)), 'logos')).rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
    });

    it('Rule A: does not treat other ftyp containers (e.g. MP4 video) as HEIC', () => {
        expect(detectImageType(bytes(0, 0, 0, 0x18, 'ftypisom', 0, 0, 0, 0))).toBeNull();
    });

    it('Rule B: rejects an avatar, logo or QR image over 2 MB', async () => {
        for (const folder of ['avatars', 'logos', 'payment-method']) {
            expect(MAX_UPLOAD_BYTES_BY_FOLDER[folder], folder).toBe(2 * MB);
            await expect(assertUploadableImage(file(REAL.png, 'a.png', 'image/png', 2 * MB + 1), folder), folder)
                .rejects.toBeInstanceOf(StorageFileTooLargeError);
        }
    });

    it('Rule B: accepts a slip up to 10 MB and rejects above', async () => {
        for (const folder of ['payments', 'plan-purchases']) {
            await expect(assertUploadableImage(file(REAL.jpeg, 's.jpg', 'image/jpeg', 10 * MB), folder), folder).resolves.toBeTruthy();
            await expect(assertUploadableImage(file(REAL.jpeg, 's.jpg', 'image/jpeg', 10 * MB + 1), folder), folder)
                .rejects.toBeInstanceOf(StorageFileTooLargeError);
        }
    });
});
