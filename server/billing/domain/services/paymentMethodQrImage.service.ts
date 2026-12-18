import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {PAYMENT_METHOD_QR_FOLDER} from "@/server/share/constants/storageBuckets";

// รูป QR ของช่องทางชำระเงินเป็น legacy (เลิกเขียนแล้ว — docs/fix/billing/payment-method-qr-rules.md) — sign/ลบได้เฉพาะไฟล์
// ใน namespace ของ workspace นี้ (`payment-method/<workSpaceId>/...`) ดู docs/fix/storage/storage-path-ownership.md
export function isOwnedQrImagePath(qrImagePath: string, workSpaceId: string): boolean {
    return isOwnedStoragePath(qrImagePath, PAYMENT_METHOD_QR_FOLDER, workSpaceId);
}
