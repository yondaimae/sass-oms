import {describe, it, expect} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// B2/B3 wiring — ทุก action ของ catalog ขอสิทธิ์ของเมนูตัวเองตามมติ (CLAUDE.md "Dynamic Menu" ข้อ 6) · OWNER ได้ทั้ง 4 · OPERATOR ไม่ได้
const DIR = path.resolve(__dirname);
const EXPECTED: Record<string, string> = {
    'productList.action.ts': 'view_product',
    'productCreate.action.ts': 'add_product',
    'productAttributeCreate.action.ts': 'add_product',
    'productUpdate.action.ts': 'change_product',
    'productMove.action.ts': 'change_product',
    'productAttributeUpdate.action.ts': 'change_product',
    'productAttributeMove.action.ts': 'change_product',
    'productDelete.action.ts': 'delete_product',
    'productAttributeDelete.action.ts': 'delete_product',
    // B3 — แพ็ก (pack_type_management) · สูตร (preset_management)
    'packTypeList.action.ts': 'view_pack_type',
    'packTypeCreate.action.ts': 'add_pack_type',
    'packTypeUpdate.action.ts': 'change_pack_type',
    'packTypeMove.action.ts': 'change_pack_type',
    'packTypeDelete.action.ts': 'delete_pack_type',
    'presetList.action.ts': 'view_preset',
    'presetCreate.action.ts': 'add_preset',
    'presetUpdate.action.ts': 'change_preset',
    'presetMove.action.ts': 'change_preset',
    'presetDelete.action.ts': 'delete_preset',
};

describe('catalog action permissions', () => {
    it('ทุกไฟล์ action มีในรายการ (เพิ่ม action ใหม่ต้องระบุสิทธิ์)', () => {
        const files = fs.readdirSync(DIR).filter((file) => file.endsWith('.action.ts')).sort();
        expect(files).toEqual(Object.keys(EXPECTED).sort());
    });

    it.each(Object.entries(EXPECTED))('%s ขอสิทธิ์ %s ผ่าน getAuthorizedActionContext', (file, permission) => {
        const content = fs.readFileSync(path.join(DIR, file), 'utf8');
        expect(content.startsWith("'use server'")).toBe(true);
        expect(content).toContain(`getAuthorizedActionContext(traceId, '${permission}')`);
    });
});
