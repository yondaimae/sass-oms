import {describe, it, expect} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// B4 wiring — ทุก action ของออเดอร์ขอสิทธิ์ของตัวเอง (CLAUDE.md "Dynamic Menu" ข้อ 6) · OWNER ได้ทั้ง 4 · OPERATOR ไม่ได้
const DIR = path.resolve(__dirname);
const EXPECTED: Record<string, string> = {
    'orderPage.action.ts': 'view_order',
    'orderCreate.action.ts': 'add_order',
    'orderUpdate.action.ts': 'change_order',
    'orderCancel.action.ts': 'change_order',
    'orderDelete.action.ts': 'delete_order',
    // B5 — แท็บ "ทำ" (อ่านอย่างเดียว)
    'productionSummary.action.ts': 'view_production',
    // B6 — แท็บ "แพ็ก" (อ่าน) + กด "เสร็จแล้ว"
    'packingList.action.ts': 'view_packing',
    'orderDone.action.ts': 'change_packing',
    // B6b — ย้อน "เสร็จแล้ว" → ค้าง
    'orderReopen.action.ts': 'change_packing',
    // B8 — คำนวณยอดตามช่วงวันส่ง (อ่านอย่างเดียว)
    'productionRange.action.ts': 'view_production',
};

describe('order action permissions', () => {
    it('ทุกไฟล์ action มีในรายการ (เพิ่ม action ใหม่ต้องระบุสิทธิ์)', () => {
        const files = fs.readdirSync(DIR).filter((file) => file.endsWith('.action.ts')).sort();
        expect(files).toEqual(Object.keys(EXPECTED).sort());
    });

    it('Rule F: ยกเลิกใช้ change_order · ลบใช้ delete_order', () => {
        expect(EXPECTED['orderCancel.action.ts']).toBe('change_order');
        expect(EXPECTED['orderDelete.action.ts']).toBe('delete_order');
    });

    it.each(Object.entries(EXPECTED))('%s ขอสิทธิ์ %s ผ่าน getAuthorizedActionContext', (file, permission) => {
        const content = fs.readFileSync(path.join(DIR, file), 'utf8');
        expect(content.startsWith("'use server'")).toBe(true);
        expect(content).toContain(`getAuthorizedActionContext(traceId, '${permission}')`);
    });
});
