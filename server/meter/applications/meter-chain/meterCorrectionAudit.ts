import {MeterCorrectionLog} from "@/server/meter/domain/repositories/meterRecord.repository";

// รูปของ before/after ใน AuditLog สำหรับการแก้เลขมิเตอร์ (BR-56) — 1 รายการต่อแถวที่ถูกแทนที่ เลขมิเตอร์/ยอด/id ไม่ใช่ PII
// ดู docs/fix/meter/meter-reading-correction.md Rule E
export function meterCorrectionAudit(corrections: MeterCorrectionLog[]) {
    const identity = (c: MeterCorrectionLog) => ({
        roomId: c.roomId,
        type: c.type,
        cycleMonth: c.cycleMonth,
        cycleYear: c.cycleYear,
        cascade: c.cascade,
    });
    return {
        before: corrections.map((c) => ({replacedId: c.replacedId, ...identity(c), ...c.before})),
        after: corrections.map((c) => ({meterReadingId: c.meterReadingId, ...identity(c), ...c.after})),
    };
}
