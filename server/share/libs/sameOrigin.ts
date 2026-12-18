// route handler ที่เปลี่ยน state ด้วย cookie ต้องตรวจ Origin เอง (server action ของ Next ตรวจให้อัตโนมัติ) — เทียบแบบเดียวกับ Next:
// host ของ Origin ต้องเท่ากับ x-forwarded-host (หลัง Caddy) หรือ Host
export const isSameOriginRequest = (request: Request): boolean => {
    const origin = request.headers.get('origin');
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    if (!origin || !host) return false;
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
};
