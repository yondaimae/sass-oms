import {describe, it, expect, vi, beforeEach} from 'vitest';

const upload = vi.fn();
const getPublicUrl = vi.fn();
vi.mock('@/server/share/libs/supabase/admin', () => ({
    supabaseAdmin: {storage: {from: vi.fn(() => ({upload, getPublicUrl}))}},
}));

import {StorageSupabaseRepository} from './storage.supabase.repository';

// B1 — ไฟล์ที่เก็บใช้ชนิดที่ server ตรวจได้ ไม่ใช่ชื่อ/ชนิดที่ client อ้าง ดู docs/fix/security/b1-b3-hardening.md
describe('StorageSupabaseRepository.upload', () => {
    beforeEach(() => {
        upload.mockReset().mockImplementation(async (path: string) => ({data: {path}, error: null}));
        getPublicUrl.mockReset().mockReturnValue({data: {publicUrl: 'https://x/p'}});
    });

    it('Rule C: uploads with the given content type and extension', async () => {
        const file = new File(['x'], 'invoice.html', {type: 'text/html'});
        const entity = await new StorageSupabaseRepository()
            .upload(file, 'platFormSlip', 'plan-purchases', 'ws-1', {mime: 'image/jpeg', ext: 'jpg'});

        const [path, , options] = upload.mock.calls[0];
        expect(path).toMatch(/^plan-purchases\/ws-1\/\d+-[a-z0-9]+\.jpg$/);
        expect(options).toEqual({contentType: 'image/jpeg', upsert: false});
        expect(entity?.mimeType).toBe('image/jpeg');
    });
});
