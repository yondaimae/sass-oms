import {describe, it, expect} from 'vitest';
import {shouldShowGenerateBar} from './billingGenerateBar';

describe('shouldShowGenerateBar()', () => {
    // Rule A' — visibility depends only on whether eligible (un-invoiced) rooms remain, never on cycle status
    // (ดู docs/feature/billing/allow-missed-room-invoice-after-publish.md — backend ไม่ block การเพิ่ม invoice
    // ห้องที่ตกหล่นเข้ารอบที่ publish/paid ไปแล้วอีกต่อไป, การซ่อนปุ่มตาม cycle status แบบเดิมจึงถูกยกเลิก)
    it('shows the generate bar whenever eligible rooms remain', () => {
        expect(shouldShowGenerateBar(3)).toBe(true);
        expect(shouldShowGenerateBar(1)).toBe(true);
    });

    // Rule B'
    it('hides the generate bar when there are no eligible rooms left', () => {
        expect(shouldShowGenerateBar(0)).toBe(false);
    });
});
