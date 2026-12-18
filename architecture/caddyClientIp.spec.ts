import {describe, it, expect} from 'vitest';
import {readFileSync} from 'fs';
import path from 'path';

// app อ่าน IP จาก X-Real-IP เท่านั้น — Caddy ต้องเชื่อเฉพาะ Cloudflare, เอา IP จาก CF-Connecting-IP และเขียนทับ X-Real-IP ที่ client ส่งมา
// ไม่งั้น rate limit ต่อ IP นับรวมทุกคนที่ออก edge เดียวกัน (หรือ bypass ได้) ดู docs/fix/security/real-client-ip-behind-cloudflare.md
const caddyfile = readFileSync(path.resolve(__dirname, '..', 'deploy/Caddyfile'), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');

// ช่วงหลักของ Cloudflare (https://www.cloudflare.com/ips/) — ตรวจตัวอย่าง ไม่ใช่ทั้งชุด เพื่อไม่ต้องแก้ test ทุกครั้งที่ Cloudflare เพิ่มช่วง
const CLOUDFLARE_SAMPLE_RANGES = ['173.245.48.0/20', '104.16.0.0/13', '172.64.0.0/13', '162.158.0.0/15', '2400:cb00::/32', '2606:4700::/32'];

describe('Caddy client ip', () => {
    it('Rule D: trusts only Cloudflare ranges and reads CF-Connecting-IP', () => {
        const trusted = caddyfile.match(/trusted_proxies\s+static\s+([^\n]+)/);
        expect(trusted, 'trusted_proxies static <ranges>').not.toBeNull();
        const ranges = trusted![1].trim().split(/\s+/);
        for (const range of CLOUDFLARE_SAMPLE_RANGES) expect(ranges).toContain(range);
        // ห้ามเชื่อทุก IP (private_ranges/0.0.0.0/0) — ใครก็ส่ง CF-Connecting-IP ปลอมได้
        expect(ranges).not.toContain('0.0.0.0/0');
        expect(ranges).not.toContain('private_ranges');
        expect(caddyfile).toMatch(/client_ip_headers\s+CF-Connecting-IP\b/);
    });

    it('Rule D: forwards the resolved client ip to the app as X-Real-IP', () => {
        expect(caddyfile).toMatch(/reverse_proxy[\s\S]*header_up\s+X-Real-IP\s+\{client_ip\}/);
    });
});
