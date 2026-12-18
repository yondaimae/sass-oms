import {headers} from "next/headers";

export const getRequestMeta = async () => {
    const headerList = await headers();
    // X-Real-IP ตั้งโดย Caddy (prod, จาก CF-Connecting-IP — deploy/Caddyfile) หรือ Vercel (staging) เท่านั้น — ไม่อ่าน X-Forwarded-For เพราะ
    // ค่าซ้ายสุด client ปลอมได้ (bypass rate limit) ไม่มี header = ip undefined (rate limit เหลือแค่ต่ออีเมล) ดู
    // docs/fix/security/real-client-ip-behind-cloudflare.md
    const ip = headerList.get('x-real-ip')?.trim() || undefined;
    const userAgent = headerList.get('user-agent') ?? undefined;

    return {ip, userAgent};
};
