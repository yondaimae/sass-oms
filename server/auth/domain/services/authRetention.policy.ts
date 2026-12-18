// อายุการเก็บข้อมูลชั่วคราวของ auth (B6) ดู docs/feature/logger/b6-data-retention.md
// AuthAttempt (key มีอีเมล/IP) และ PasswordResetAttempt (อีเมลเต็ม) ใช้แค่นับ rate limit — window ยาวสุด 24 ชม.
// เก็บ 2 เท่าแล้วลบ (เก็บเท่าที่จำเป็นตาม PDPA) — test ล็อกว่านานกว่า window ยาวสุดเสมอ
export const AUTH_ATTEMPT_RETENTION_HOURS = 48;

// ลิงก์ reset อายุ 60 นาที ใช้ครั้งเดียว — ลบเมื่อหมดอายุเกิน 1 วัน (ครอบทั้งที่ใช้แล้วและไม่ได้ใช้)
export const RESET_TOKEN_GRACE_HOURS = 24;

export const hoursBefore = (now: Date, hours: number): Date => new Date(now.getTime() - hours * 60 * 60 * 1000);
