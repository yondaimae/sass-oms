/** @type {import('next').NextConfig} */
const nextConfig = {
    // สร้าง .next/standalone (server.js + node_modules เท่าที่ใช้จริง) สำหรับ Docker image — ดู Dockerfile
    output: 'standalone',
    images: {
        unoptimized: true,
    },
    logging: {
        // ค่าเริ่มต้นของ Next.js 16 พิมพ์ argument ของทุก server action ลง terminal (รวมอีเมล/รหัสผ่านตอน sign-in) — ปิดตามกติกา
        // ห้าม PII ใน log ดู docs/fix/logger/pii-in-logs.md
        serverFunctions: false,
    },
    experimental: {
        serverActions: {
            // storageUploadAction ส่ง File ตรงเป็น body ของ server action — UI ประกาศ limit สูงสุดไว้ที่ 10MB
            // (สลิปโอนเงินใน ConfirmPaymentDialog) ต้อง >= ค่านั้นเผื่อ multipart overhead
            bodySizeLimit: '12mb',
        },
    },
    // security headers ทุก response — ยังไม่ใส่ CSP เต็ม (ต้องไล่ origin ของ font/รูป/analytics ก่อน) ใส่แค่ frame-ancestors
    // Permissions-Policy ห้ามปิด web-share/clipboard (แชร์ใบแจ้งหนี้, คัดลอก error) ดู docs/fix/security/b1-b3-hardening.md
    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    {key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains'},
                    {key: 'X-Content-Type-Options', value: 'nosniff'},
                    {key: 'X-Frame-Options', value: 'DENY'},
                    {key: 'Content-Security-Policy', value: "frame-ancestors 'none'"},
                    {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
                    {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()'},
                ],
            },
        ]
    },
}

export default nextConfig
