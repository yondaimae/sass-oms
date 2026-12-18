import {describe, it, expect, vi} from 'vitest';

vi.mock('@/server/share/libs/supabase/proxy', () => ({updateSession: vi.fn()}));
import {config} from '@/proxy';

// ไฟล์ static ใน public/ ต้องไม่ผ่าน proxy (auth) — ไม่งั้นผู้ใช้ที่ยังไม่ login ถูก redirect ไป /signin แทนได้ไฟล์
// (favicon/manifest บนหน้า signin หาย) ใช้ regex เดียวกับที่ Next แปลง matcher (ทั้ง path ต้อง match)
const matches = (pathname: string) => config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(pathname));

describe('proxy matcher', () => {
    it('skips favicon, icon and web manifest files so signed-out visitors get them', () => {
        for (const path of [
            '/favicon_io/favicon.ico',
            '/favicon_io/favicon-32x32.png',
            '/favicon_io/apple-touch-icon.png',
            '/favicon_io/site.webmanifest',
            '/logo-dorm-city.png',
        ]) {
            expect(matches(path), path).toBe(false);
        }
    });

    it('still runs on app pages', () => {
        for (const path of ['/', '/rooms', '/signin', '/billing/abc']) expect(matches(path), path).toBe(true);
    });
});
