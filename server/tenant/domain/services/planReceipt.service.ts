import {PlatformSellerProfile} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {PlanReceiptSeller} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {SellerProfileIncompleteError} from "@/server/tenant/domain/errors/tenant.error";

// ใบเสร็จรับเงินค่าแผน — pure functions ไม่แตะ DB ดู docs/feature/tenant/plan-purchase-receipt.md

// RC + เลข 6 หลัก ยาวขึ้นเองเมื่อเกิน (ไม่ตัดหลัก — เลขไม่ซ้ำ) เหมือนเลขใบสั่งซื้อ PO
export const formatReceiptNo = (n: number): string => {
    if (!Number.isInteger(n) || n < 1) throw new Error(`invalid receipt counter value: ${n}`);
    return `RC${String(n).padStart(6, '0')}`;
};

const filled = (value: string | null | undefined): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed === '' ? null : trimmed;
};

// D5 — ออกใบเสร็จได้เมื่อมีชื่อแบรนด์ ชื่อผู้ขาย ที่อยู่ และช่องทางติดต่ออย่างน้อย 1 ทาง (อีเมล/LINE)
export const toReceiptSeller = (profile: PlatformSellerProfile | null): PlanReceiptSeller => {
    const brandName = filled(profile?.brandName);
    const legalName = filled(profile?.legalName);
    const address = filled(profile?.address);
    const email = filled(profile?.email);
    const lineId = filled(profile?.lineId);
    if (!brandName || !legalName || !address || (!email && !lineId)) {
        throw new SellerProfileIncompleteError();
    }
    return {brandName, legalName, address, email, lineId};
};

// Rule F — ผู้ขายไม่ได้จดทะเบียนบริษัทและไม่ได้จด VAT: คำเหล่านี้ห้ามอยู่บนใบสั่งซื้อ/ใบเสร็จ (component test + architecture/receiptWording.spec.ts)
export const RECEIPT_FORBIDDEN_WORDS: readonly RegExp[] = [/บริษัท/, /ใบกำกับภาษี/, /ภาษี/, /\bVAT\b/i];

const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

// อ่านเลข 0-999999 — hasHigher = มีหลักล้านนำหน้า (1 ในหลักหน่วยอ่านว่า "เอ็ด")
const readBelowMillion = (n: number, hasHigher: boolean): string => {
    const digits = String(n).split('').map(Number);
    return digits.map((digit, index) => {
        const place = digits.length - 1 - index;
        if (digit === 0) return '';
        if (place === 1) return digit === 1 ? 'สิบ' : digit === 2 ? 'ยี่สิบ' : `${DIGITS[digit]}สิบ`;
        if (place === 0 && digit === 1 && (n > 9 || hasHigher)) return 'เอ็ด';
        return `${DIGITS[digit]}${PLACES[place]}`;
    }).join('');
};

const readInteger = (n: number): string => {
    if (n >= 1_000_000) {
        const rest = n % 1_000_000;
        return `${readInteger(Math.floor(n / 1_000_000))}ล้าน${rest > 0 ? readBelowMillion(rest, true) : ''}`;
    }
    return readBelowMillion(n, false);
};

// จำนวนเงินเป็นตัวอักษรไทย เช่น 249 → "สองร้อยสี่สิบเก้าบาทถ้วน", 1990.50 → "...บาทห้าสิบสตางค์"
export const bahtText = (amount: number): string => {
    const satangTotal = Math.round(amount * 100);
    const baht = Math.floor(satangTotal / 100);
    const satang = satangTotal % 100;
    const bahtPart = baht === 0 ? DIGITS[0] : readInteger(baht);
    return `${bahtPart}บาท${satang === 0 ? 'ถ้วน' : `${readBelowMillion(satang, false)}สตางค์`}`;
};
