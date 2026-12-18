# IP จริงของผู้ใช้หลัง Cloudflare + Caddy

> **Status: ✅ Implemented (โค้ด)** — branch `fix/storage-action-permission`, 24 ต.ค. 2569 — **ยังไม่ deploy**: user ต้องวาง `deploy/Caddyfile`
> ใหม่บน VPS, `caddy validate` แล้ว reload และยืนยัน `AuditLog.ip` ตาม Verification (ตอน implement validate Caddyfile ในเครื่องไม่ได้ — ไม่มี docker/caddy)
> ที่มา: security audit ทั้ง codebase 24 ต.ค. 2569 (finding #2)

## บริบท/ปัญหา

### เส้นทางของ request ใน production
`ผู้ใช้ → Cloudflare (proxied, SSL Full (strict)) → Caddy (deploy/Caddyfile) → web-1/web-2:3000`

### จุดที่อ่าน IP
- `server/share/libs/requestMeta.ts:5` — เอาค่า**ซ้ายสุด**ของ `x-forwarded-for` (ถ้าไม่มีค่อยใช้ `x-real-ip`)
- ค่านี้ไหลไปที่ `getAuthorizedActionContext()` / `getPlatformAdminContext()` / action ก่อน login ทั้งหมด (`signInEmail`,
  `signupEmail`, `forgotPassword`, `resetPassword`, `verifyEmail`, `verificationEmailResend`) → `audit.ip` ของทุก UseCase

### root cause
- `deploy/Caddyfile` ไม่ได้ตั้ง `trusted_proxies` — Caddy (v2.5+) จึง**ทิ้ง** `X-Forwarded-For` ที่เข้ามา แล้วเขียนเป็น IP ของ peer ที่ต่อตรง
  ซึ่งคือ **IP ของ edge Cloudflare** ไม่ใช่ผู้ใช้
- ผลคือทุก request ที่มาจาก PoP เดียวกัน (ผู้ใช้ไทยส่วนใหญ่ออก BKK) ใช้ IP ชุดเล็กๆ ร่วมกัน

### ผลกระทบ
1. **rate limit ต่อ IP กลายเป็น limit รวมทั้งระบบ** (`server/auth/domain/services/authRateLimit.service.ts:16-20`):
   - `SIGN_UP_SUCCESS_PER_IP` 3 ครั้ง/วัน — สมัครสำเร็จ 3 คนจาก edge เดียวกัน คนที่ 4 ของวันนั้นสมัครไม่ได้
   - `SIGN_UP_PER_IP` 5 ครั้ง/ชม., `SIGN_IN_FAIL_PER_IP` 20 ครั้ง/15 นาที, `VERIFY_RESEND_PER_IP` 10 ครั้ง/ชม.
   - ผู้โจมตีคนเดียวยิง sign-in ผิด 20 ครั้ง = ผู้ใช้จริงทุกคนที่ออก edge เดียวกัน sign-in ไม่ได้ 15 นาที (lockout-DoS ที่ Rule D ตั้งใจกันไว้)
2. **`AuditLog` / `ErrorLog` บันทึก IP ของ Cloudflare** — ใช้สืบย้อนเหตุการณ์ไม่ได้
3. **กับดักถ้าแก้ครึ่งเดียว** — ถ้าเพิ่ม `trusted_proxies` อย่างเดียวโดยไม่แก้ `requestMeta.ts` Caddy จะส่ง `X-Forwarded-For` ที่ client ใส่มาเองต่อ
   (Cloudflare ต่อท้ายค่าที่ client ส่ง) → ค่าซ้ายสุดเป็นค่าที่ผู้โจมตีกำหนด → **bypass rate limit ได้ทุกตัว**

### วิธียืนยันบน production (ก่อนแก้)
ดู `ip` ของ `AuditLog` ล่าสุด — ถ้าเป็นช่วง `104.16.0.0/13`, `172.64.0.0/13`, `162.158.0.0/15` ฯลฯ แปลว่าเป็นปัญหานี้จริง

### staging (Vercel)
Vercel เขียนทับ `x-real-ip`/`x-forwarded-for` ด้วย IP จริงของ client เอง — แผนนี้ (อ่าน `x-real-ip` ก่อน) ใช้ได้ทั้งสองที่

## แนวทางแก้ไข

### Infra — `deploy/Caddyfile`
- เชื่อเฉพาะ Cloudflare เป็น proxy และเอา IP จาก `CF-Connecting-IP` (Cloudflare เขียนทับ header นี้เสมอ client ปลอมไม่ได้)
- ส่ง IP ที่ resolve แล้วต่อให้ app ด้วย `X-Real-IP` (`header_up` **แทนที่** ค่าที่ client ส่งมา)

```caddyfile
{
	servers {
		# ช่วง IP ของ Cloudflare (https://www.cloudflare.com/ips/) — อัปเดตเมื่อ Cloudflare ประกาศช่วงใหม่
		trusted_proxies static 173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
		client_ip_headers CF-Connecting-IP
	}
}

{$DOMAIN} {
	# ...
	reverse_proxy web-1:3000 web-2:3000 {
		# IP จริงของผู้ใช้ (จาก CF-Connecting-IP เมื่อ peer เป็น Cloudflare, ไม่งั้นเป็น IP ของ peer เอง) — app อ่าน header นี้
		header_up X-Real-IP {client_ip}
		# ...
	}
}
```

- request ที่ยิงตรงเข้า origin (ข้าม Cloudflare) peer ไม่อยู่ใน `trusted_proxies` → `{client_ip}` = IP ของ peer จริง → ยังถูกต้อง

### Backend — `server/share/libs/requestMeta.ts`
- อ่าน `x-real-ip` อย่างเดียว — **เลิกอ่าน `x-forwarded-for`** (ค่าซ้ายสุดของ header นี้ client กำหนดเองได้)
- container `web-*` เปิดแค่ `expose` ใน network ภายในของ compose — มีแต่ Caddy ที่ต่อถึง จึงเชื่อ `x-real-ip` ได้
- ไม่มี header (dev local ที่ไม่มี proxy) → `ip: undefined` → rate limit ตัด limit ต่อ IP ออกเหลือแค่ต่ออีเมล ตาม Rule J เดิม

```ts
export const getRequestMeta = async () => {
    const headerList = await headers();
    // X-Real-IP ตั้งโดย Caddy (prod, จาก CF-Connecting-IP) หรือ Vercel (staging) เท่านั้น — ไม่อ่าน X-Forwarded-For เพราะค่าซ้ายสุด
    // client ปลอมได้ ดู docs/fix/security/real-client-ip-behind-cloudflare.md
    const ip = headerList.get('x-real-ip')?.trim() || undefined;
    const userAgent = headerList.get('user-agent') ?? undefined;
    return {ip, userAgent};
};
```

### Infra เสริม (user ทำเอง ไม่ใช่โค้ด) — ล็อก origin
- firewall ของ VPS เปิด 80/443 ให้ทุก IP (`docs/deploy/launch-checklist.md:106`) — จำกัดให้เฉพาะช่วง IP ของ Cloudflare (ufw) หรือเปิด
  Authenticated Origin Pulls เพื่อไม่ให้ใครข้าม WAF/rate limit ของ Cloudflare ได้
- ไม่บังคับสำหรับ fix นี้ (IP ยังถูกต้องแม้ยิงตรง) แต่ควรทำ — เพิ่มเป็นข้อแนะนำใน `docs/deploy/launch-checklist.md` ส่วน VPS แล้ว

### ลำดับ deploy (สำคัญ)
- โค้ด (`requestMeta.ts`) กับ `deploy/Caddyfile` ต้องขึ้น**พร้อมกัน** — ถ้า image ใหม่ขึ้นก่อน Caddyfile ใหม่ จะไม่มี `X-Real-IP` → `ip` เป็น
  `undefined` ทุก request (rate limit เหลือแค่ต่ออีเมล, audit ไม่มี IP) จนกว่า Caddy จะ reload — ไม่พัง แต่ควรวาง Caddyfile + reload ก่อน
  แล้วค่อย deploy image (Caddyfile ใหม่กับ image เก่าก็ยังทำงานได้: app เก่าอ่าน XFF ซึ่งตอนนี้ Caddy ต่อค่าจาก Cloudflare — ช่วงสั้นๆ ระหว่างนี้
  ค่าซ้ายสุดเป็นค่าที่ client ส่ง จึงควรทำสองขั้นนี้ติดกัน)

## Tests

### Business rule tests
- **Rule A — rate limit ต้องผูกกับ IP ของผู้ใช้จริง ไม่ใช่ proxy**
  - `it('uses X-Real-IP as the client ip')`
- **Rule B — ค่าที่ client ส่งมาเองต้องไม่มีผลกับ IP ที่ระบบใช้ (กัน bypass rate limit)**
  - `it('ignores a client-supplied X-Forwarded-For when X-Real-IP is present')`
  - `it('ignores X-Forwarded-For entirely when X-Real-IP is absent')` — ได้ `undefined` ไม่ใช่ค่าจาก XFF
- **Rule C — ไม่รู้ IP ต้องไม่ล้ม และไม่ใช้ค่าว่าง** (ต่อ Rule J ของ auth rate limit)
  - `it('returns undefined ip when X-Real-IP is missing or blank')`
- **Rule D — config ของ proxy ต้องไม่ถอยกลับโดยไม่รู้ตัว** (`architecture/caddyClientIp.spec.ts` อ่าน `deploy/Caddyfile` เป็นข้อความ)
  - `it('trusts only Cloudflare ranges and reads CF-Connecting-IP')`
  - `it('forwards the resolved client ip to the app as X-Real-IP')`

### Wiring/plumbing tests
- `server/share/libs/requestMeta.spec.ts` (ใหม่ — mock `next/headers`) ครอบ Rule A–C + user agent
- `architecture/caddyClientIp.spec.ts` (ใหม่) ครอบ Rule D — ตรวจตัวอย่างช่วงหลักของ Cloudflare ไม่ใช่ทั้งชุด และห้าม `0.0.0.0/0`/`private_ranges`
- spec เดิมของ action ก่อน login ที่ mock `getRequestMeta` ไม่ต้องแก้ (signature เดิม `{ip, userAgent}`)

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- `caddy validate --config deploy/Caddyfile` (หรือ `docker run --rm -v $PWD/deploy/Caddyfile:/etc/caddy/Caddyfile caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile`)
- หลัง deploy (user ทำ): sign-in 1 ครั้งแล้วดู `AuditLog.ip` ล่าสุด — ต้องเป็น IP จริงของเครื่อง (เทียบกับ https://www.cloudflare.com/cdn-cgi/trace)
  ไม่ใช่ช่วงของ Cloudflare
- ลองยิง `curl -H 'X-Forwarded-For: 1.2.3.4' -H 'X-Real-IP: 1.2.3.4'` ผ่านโดเมนจริง → `AuditLog.ip` ต้องไม่ใช่ `1.2.3.4`
