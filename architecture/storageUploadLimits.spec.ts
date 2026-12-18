import {describe, it, expect} from 'vitest';
import {readFileSync} from 'fs';
import path from 'path';
import {MAX_UPLOAD_BYTES_BY_FOLDER} from '@/server/storage/domain/services/storageFileGuard.service';
import {ALLOWED_STORAGE_FOLDERS} from '@/server/share/constants/storageBuckets';

// B1 — ขนาดที่ฟอร์มบอกผู้ใช้ต้องเท่ากับที่ server บังคับจริง (UI import ค่าจาก server/storage/domain ไม่ได้ จึงคุมด้วย test)
// docs/fix/security/b1-b3-hardening.md — ฟอร์มช่องทางชำระเงินไม่อัปโหลดรูป QR แล้ว (docs/fix/billing/payment-method-qr-rules.md)
const UI_LIMITS: { file: string; constant: string; folder: string }[] = [
    {file: 'components/settings/profileInfoForm.tsx', constant: 'MAX_AVATAR_SIZE_MB', folder: 'avatars'},
    {file: 'components/workspace/profileForm.tsx', constant: 'MAX_LOGO_SIZE_MB', folder: 'logos'},
    {file: 'app/(dashboard)/settings/plan/orders/[id]/components/OrderSlipForm.tsx', constant: 'MAX_SLIP_SIZE_MB', folder: 'plan-purchases'},
    {file: 'app/(dashboard)/(protected)/billing/components/ConfirmPaymentDialog.tsx', constant: 'MAX_SLIP_SIZE_MB', folder: 'payments'},
    {file: 'app/(dashboard)/(protected)/billing/components/ReplaceSlipDialog.tsx', constant: 'MAX_SLIP_SIZE_MB', folder: 'payments'},
];

const readMb = (file: string, constant: string) => {
    const source = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    const match = source.match(new RegExp(`const ${constant} = (\\d+);`));
    return match ? Number(match[1]) : null;
};

describe('upload size limits', () => {
    it.each(UI_LIMITS)('$file declares the same limit the server enforces for $folder', ({file, constant, folder}) => {
        expect(readMb(file, constant)).toBe(MAX_UPLOAD_BYTES_BY_FOLDER[folder] / (1024 * 1024));
    });

    it('every folder the server accepts has a size limit', () => {
        const folders = Object.values(ALLOWED_STORAGE_FOLDERS).flat();
        expect(folders.filter((folder) => MAX_UPLOAD_BYTES_BY_FOLDER[folder] === undefined)).toEqual([]);
    });
});
