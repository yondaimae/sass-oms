import type {CookieOptions} from '@supabase/ssr';

// นโยบาย cookie session ของ Supabase (เก็บ access + refresh token) — จุดเดียวที่ server.ts และ proxy.ts ใช้ร่วมกัน
// ดู docs/fix/security/session-cookie-axios-token-log.md

// 30 วันแบบเลื่อน: ทุกครั้งที่ proxy refresh access token (หมดอายุทุก 1 ชม.) library เขียน cookie ใหม่ → ได้ 30 วันเต็มอีกรอบ
// คุมแค่ว่า browser เก็บ cookie นานเท่าไร ไม่ได้ revoke refresh token ฝั่ง Supabase
export const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

// secure เฉพาะ production — Safari ไม่รับ cookie Secure บน http://localhost และทุก browser ไม่รับบน http://<LAN IP> (เปิด dev จากมือถือ)
// production/staging อยู่หลัง HTTPS + HSTS และรันด้วย NODE_ENV=production เสมอ
export const sessionCookieOptions = (): CookieOptions => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
});

// @supabase/ssr 0.5.2 merge cookieOptions แล้วเขียนทับ maxAge กลับเป็น 400 วันเสมอ — บังคับนโยบายตอนเขียนจริงใน setAll
// ลบ cookie (sign-out) library ส่ง maxAge: 0 — ต้องคงไว้ ไม่งั้น cookie ไม่ถูกลบ
export const applySessionCookiePolicy = (options: CookieOptions = {}): CookieOptions => ({
    ...options,
    ...sessionCookieOptions(),
    maxAge: options.maxAge === 0 ? 0 : SESSION_COOKIE_MAX_AGE_SECONDS,
});
