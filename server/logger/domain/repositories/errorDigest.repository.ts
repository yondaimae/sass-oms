// สรุป ErrorLog ช่วงเวลาหนึ่ง (อีเมลสรุป error ประจำวัน) ดู docs/feature/logger/error-digest-email.md
export interface ErrorDigestGroup {
    action: string;
    layer: string;
    message: string;
    count: number;
    lastSeenAt: Date;
    exampleTraceId: string; // traceId ของครั้งล่าสุด — ใช้ตามต่อใน DB/log
}

export interface ErrorDigestSummary {
    unexpectedTotal: number; // error ที่ระบบไม่ได้จัดการ (isExpected = false)
    expectedTotal: number; // DomainError (ผู้ใช้กรอกผิด, แผนหมดอายุ ฯลฯ) — รายงานเป็นตัวเลขเดียว
    groupCount: number; // จำนวนกลุ่มทั้งหมดของ unexpected (อาจมากกว่าที่คืนใน groups)
    groups: ErrorDigestGroup[]; // unexpected เท่านั้น เรียงจากเยอะสุด ไม่เกิน limit
}

export interface IErrorDigestRepository {
    summarizeSince(since: Date, limit: number): Promise<ErrorDigestSummary>;
}
