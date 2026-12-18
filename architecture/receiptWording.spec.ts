import {describe, it, expect} from 'vitest';
import fs from 'fs';
import path from 'path';
import {RECEIPT_FORBIDDEN_WORDS} from '@/server/tenant/domain/services/planReceipt.service';
import {stripComments} from './wording';

// ใบสั่งซื้อ/ใบเสร็จรับเงินค่าแผน — ผู้ขายยังไม่ได้จดทะเบียนบริษัทและไม่ได้จด VAT: ห้ามคำว่า บริษัท / ใบกำกับภาษี / ภาษี / VAT
// ในข้อความที่แสดงบนเอกสารทั้งสอง (component test ตรวจหน้าจริงอีกชั้น — ไฟล์นี้กันข้อความใหม่ที่เพิ่มทีหลัง)
// docs/feature/tenant/plan-purchase-receipt.md (Rule F)
const ROOT = path.resolve(__dirname, '..');

export const RECEIPT_TEXT_SOURCES = [
    'messages/locales/th/content/order.ts',
    'messages/locales/th/content/receipt.ts',
    'app/(dashboard)/settings/plan/orders/[id]/order-page-client.tsx',
    'app/(dashboard)/settings/plan/orders/[id]/receipt/page.tsx',
    'app/(dashboard)/settings/plan/orders/[id]/receipt/receipt-page-client.tsx',
    'app/(dashboard)/settings/plan/components/PlanReceiptSheet.tsx',
    'app/(admin)/admin/plan-purchases/[id]/receipts/page.tsx',
    'app/(admin)/admin/plan-purchases/[id]/receipts/receipts-page-client.tsx',
];

export const findForbiddenWording = (file: string, source: string) =>
    RECEIPT_FORBIDDEN_WORDS
        .filter((pattern) => pattern.test(stripComments(source)))
        .map((pattern) => `${file}: matches ${pattern}`);

describe('findForbiddenWording', () => {
    it('flags company, tax-invoice and VAT wording in text', () => {
        expect(findForbiddenWording('a.tsx', '<p>บริษัท ตัวอย่าง</p>')).toHaveLength(1);
        expect(findForbiddenWording('a.ts', "title: 'ใบกำกับภาษี'")).not.toEqual([]);
        expect(findForbiddenWording('a.ts', "vat: 'VAT 7%'")).not.toEqual([]);
    });

    it('ignores comments and words that only contain the letters v-a-t', () => {
        expect(findForbiddenWording('a.ts', '// ห้ามใช้คำว่าบริษัท\n/* VAT */\nconst isPrivate = true;')).toEqual([]);
    });
});

describe('purchase order and receipt text', () => {
    it('Rule F: none of the PO or receipt sources contain บริษัท, ใบกำกับภาษี, ภาษี or VAT', () => {
        const findings = RECEIPT_TEXT_SOURCES.flatMap((file) => {
            const full = path.join(ROOT, file);
            expect(fs.existsSync(full), `${file} should exist`).toBe(true);
            return findForbiddenWording(file, fs.readFileSync(full, 'utf8'));
        });
        expect(findings).toEqual([]);
    });
});
