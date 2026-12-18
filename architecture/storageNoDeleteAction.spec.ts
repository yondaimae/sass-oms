import {describe, it, expect} from 'vitest';
import {readdirSync, readFileSync} from 'fs';
import path from 'path';

// การลบไฟล์ทุกครั้งต้องผ่าน Public Service ของ domain เจ้าของ (ที่รู้ว่าไฟล์ยังถูกอ้างถึงไหม) — ไม่มี server action กลางให้ client ลบตรง
// ดู docs/fix/storage/storage-action-permission.md
const ACTIONS_DIR = path.resolve(__dirname, '..', 'server/storage/infrastructure/actions');

describe('storage actions', () => {
    it('Rule C: does not export a storage delete server action', () => {
        const actions = readdirSync(ACTIONS_DIR).filter((file) => file.endsWith('.action.ts'));
        const deleting = actions.filter((file) =>
            /delete/i.test(file) || /storageDeleteUseCase|\.delete\(/.test(readFileSync(path.join(ACTIONS_DIR, file), 'utf8')));
        expect(deleting).toEqual([]);
    });
});
