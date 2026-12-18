import {describe, it, expect} from 'vitest';
import fs from 'fs';
import path from 'path';
import {stripComments} from './wording';

// ผู้ให้บริการเป็นบุคคลธรรมดาในนามแบรนด์ CodeNormal ไม่ใช่นิติบุคคล — หน้านโยบายความเป็นส่วนตัว/ข้อกำหนดการให้บริการห้ามเรียกตัวเองว่า "บริษัท"
// และราคาแผนเป็นราคาสุทธิ (ยังไม่ได้จด VAT) ข้อกำหนดต้องบอกไว้ docs/feature/tenant/plan-purchase-receipt.md (task ต่อเนื่อง)
const ROOT = path.resolve(__dirname, '..');
const read = (file: string) => stripComments(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const LEGAL_PAGES = ['app/terms/page.tsx', 'app/privacy/page.tsx'];

describe('legal pages', () => {
    it.each(LEGAL_PAGES)('never call the service provider a company (บริษัท): %s', (file) => {
        expect(read(file)).not.toMatch(/บริษัท/);
    });

    it('states in the terms that plan prices are final net prices and that any future VAT change is announced in advance', () => {
        const terms = read('app/terms/page.tsx');
        expect(terms).toMatch(/ราคาสุทธิ/);
        expect(terms).toMatch(/แจ้ง[^"]*ล่วงหน้า/);
    });

    it('keeps a cancellation and refund section right after the price section, with the refund cases and the refund deadline', () => {
        const terms = read('app/terms/page.tsx');
        const headings = [...terms.matchAll(/heading: "(\d+)\. ([^"]+)"/g)].map(([, no, title]) => ({no: Number(no), title}));
        const price = headings.findIndex((h) => h.title === 'ค่าบริการแผนและราคา');
        expect(headings[price + 1]?.title).toBe('การยกเลิกและการคืนเงิน');
        // เลขข้อเรียงต่อกันไม่ข้าม/ไม่ซ้ำ หลังแทรกข้อใหม่
        expect(headings.map((h) => h.no)).toEqual(headings.map((_, i) => i + 1));
        for (const clause of ['ทดลองใช้บริการได้ฟรี 30 วัน', 'ชำระซ้ำหรือเกินยอด', 'ไม่อนุมัติการชำระ', 'แจ้งภายใน 7 วัน', 'เกิน 3 วัน', 'ภายใน 7 วันทำการ']) {
            expect(terms).toContain(clause);
        }
    });

    it('lists both refund channels (email and LINE) in the contact section, as the refund section promises', () => {
        const contact = /heading: "\d+\. ช่องทางการติดต่อ",\s*body: \[([\s\S]*?)\]/.exec(read('app/terms/page.tsx'))?.[1] ?? '';
        expect(contact).toMatch(/อีเมล [\w.+-]+@[\w.-]+/);
        expect(contact).toMatch(/LINE @\w+/);
    });

    it('promises the same Free Trial length that signup actually grants', () => {
        const signup = read('server/auth/applications/sigup-email/signupEmail.orchestrator.ts');
        const trialDays = /const TRIAL_DAYS = (\d+);/.exec(signup)?.[1];
        expect(trialDays, 'TRIAL_DAYS not found in signup').toBeDefined();
        expect(read('app/terms/page.tsx')).toContain(`ทดลองใช้บริการได้ฟรี ${trialDays} วันก่อนชำระเงิน`);
    });

    it('keeps no unused legal texts in messages, where company wording used to hide', () => {
        for (const file of ['messages/locales/th/content/pdpa.ts', 'messages/locales/th/content/termAndCondition.ts']) {
            expect(fs.existsSync(path.join(ROOT, file)), `${file} should be removed`).toBe(false);
        }
    });
});
