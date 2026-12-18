import {StorageFileTooLargeError, StorageFileTypeNotAllowedError} from "@/server/storage/domain/errors/storage.error";

// ชนิดไฟล์ตัดสินจาก byte จริงของไฟล์ ไม่เชื่อชื่อ/ชนิดที่ client ส่งมา (B1 — docs/fix/security/b1-b3-hardening.md)
export type DetectedImage = { mime: string; ext: string };

const MB = 1024 * 1024;

// ต้องตรงกับขนาดที่ฟอร์มฝั่ง UI ประกาศ — คุมด้วย storageUploadLimits.spec.ts
export const MAX_UPLOAD_BYTES_BY_FOLDER: Record<string, number> = {
    avatars: 2 * MB,
    logos: 2 * MB,
    'payment-method': 2 * MB,
    payments: 10 * MB,
    'plan-purchases': 10 * MB,
};

const HEAD_BYTES = 16;
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx']);
const HEIF_BRANDS = new Set(['mif1', 'msf1']);

const ascii = (head: Uint8Array, start: number, end: number) => String.fromCharCode(...head.subarray(start, end));
const startsWith = (head: Uint8Array, signature: number[]) => signature.every((b, i) => head[i] === b);

export function detectImageType(head: Uint8Array): DetectedImage | null {
    if (startsWith(head, [0xff, 0xd8, 0xff])) return {mime: 'image/jpeg', ext: 'jpg'};
    if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return {mime: 'image/png', ext: 'png'};
    const gif = ascii(head, 0, 6);
    if (gif === 'GIF87a' || gif === 'GIF89a') return {mime: 'image/gif', ext: 'gif'};
    if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return {mime: 'image/webp', ext: 'webp'};
    if (ascii(head, 4, 8) === 'ftyp') {
        const brand = ascii(head, 8, 12);
        if (HEIC_BRANDS.has(brand)) return {mime: 'image/heic', ext: 'heic'};
        if (HEIF_BRANDS.has(brand)) return {mime: 'image/heif', ext: 'heif'};
    }
    return null;
}

export async function assertUploadableImage(file: File, folder: string): Promise<DetectedImage> {
    const maxBytes = MAX_UPLOAD_BYTES_BY_FOLDER[folder];
    if (maxBytes === undefined || file.size > maxBytes) throw new StorageFileTooLargeError();
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    const image = detectImageType(head);
    if (!image) throw new StorageFileTypeNotAllowedError();
    return image;
}
