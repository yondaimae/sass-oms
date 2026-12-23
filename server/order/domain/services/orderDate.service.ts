// B4 — วันที่ของออเดอร์ = วันตามปฏิทิน ("YYYY-MM-DD") ไม่ใช่เวลา · เก็บในคอลัมน์ DATE — docs/feature/bakery/B4-order-entry.md
// ร้านอยู่ Asia/Bangkok: "วันนี้" คิดตามเวลาไทยเสมอ (server รันเขตเวลาไหนก็ได้) · pure function ไม่ผูก DB/framework
export const SHOP_TIME_ZONE = 'Asia/Bangkok';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// en-CA จัดรูปเป็น YYYY-MM-DD
const shopDateFormat = new Intl.DateTimeFormat('en-CA', {timeZone: SHOP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'});

export function todayInShopTimeZone(now: Date = new Date()): string {
    return shopDateFormat.format(now);
}

// B6 — เลยกำหนด = วันส่งก่อนวันนี้ (YYYY-MM-DD เทียบเป็นข้อความได้) · วันนี้เองไม่นับ
export function isOverdue(dueOn: string, today: string): boolean {
    return dueOn < today;
}

// วันที่มีจริงตามปฏิทิน (2026-02-30 / 2026-13-01 ไม่ผ่าน)
export function isIsoDate(value: string): boolean {
    const match = ISO_DATE.exec(value);
    if (!match) return false;
    const [, year, month, day] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// คอลัมน์ @db.Date ของ Prisma = Date เที่ยงคืน UTC — แปลงด้วย UTC เท่านั้น (getDate() ตามเขตเวลาเครื่องทำวันเลื่อน)
export const isoDateToDbDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

export const dbDateToIsoDate = (value: Date): string => value.toISOString().slice(0, 10);

// B7 — หน้าต่างของแท็บ "ทำ" (docs/feature/bakery/B7-production-week.md) · คำนวณด้วยปฏิทิน UTC ล้วน (ไม่ผูกเขตเวลาเครื่อง)
const DAY_MS = 24 * 60 * 60 * 1000;
const isoToUtcMs = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`);

export const addDaysToIso = (iso: string, days: number): string => new Date(isoToUtcMs(iso) + days * DAY_MS).toISOString().slice(0, 10);

// B7 รอบ 6 — หน้าต่าง = สัปดาห์ปฏิทิน: จันทร์ของสัปดาห์ที่มีวันนั้น (อาทิตย์เป็นวันสุดท้ายของสัปดาห์ที่เริ่มจันทร์ก่อนหน้า)
export const weekStartMonday = (iso: string): string => {
    const weekday = new Date(isoToUtcMs(iso)).getUTCDay(); // 0 = อาทิตย์
    return addDaysToIso(iso, -((weekday + 6) % 7));
};

export const SHOP_DATE_MIN = '2000-01-01';
export const SHOP_DATE_MAX = '2099-12-31';
// วันที่ที่รับได้ (รูปแบบ YYYY-MM-DD เทียบเป็นข้อความได้) — นอกช่วงถือว่าผิด กัน year overflow
export const isShopDateInRange = (iso: string): boolean => iso >= SHOP_DATE_MIN && iso <= SHOP_DATE_MAX;
