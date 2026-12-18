// อายุการเก็บ log (B6) ดู docs/feature/logger/b6-data-retention.md
// AuditLog มี actor/IP/user agent/เวลา = ข้อมูลจราจรทางคอมพิวเตอร์ — พ.ร.บ.คอมพิวเตอร์ฯ ม.26 กำหนดขั้นต่ำ 90 วัน (test ล็อกไว้)
export const AUDIT_LOG_RETENTION_DAYS = 365;
export const ERROR_LOG_RETENTION_DAYS = 90;

// ลบทีละชุดเพื่อไม่ lock ตารางนาน — ค้างเกินต่อรอบ (BATCH × MAX_BATCHES แถว) ก็ไปต่อรอบถัดไป
export const RETENTION_BATCH_SIZE = 5000;
export const RETENTION_MAX_BATCHES = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

export const cutoffOf = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);
