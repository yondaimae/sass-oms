import {roundMoney} from "@/server/share/libs/money";
import {MeterRecordProps} from "@/server/meter/domain/entities/meterRecord.entity";
import {MeterChainReading} from "@/server/meter/domain/repositories/meterRecord.repository";
import {
    MeterNextReadingBelowError,
    MeterPrevReadingLockedError,
    MeterPrevReadingMismatchError,
} from "@/server/meter/domain/errors/meter.error";

export type {MeterChainReading} from "@/server/meter/domain/repositories/meterRecord.repository";

export const REASON_CHAIN_CASCADE = 'ปรับเลขครั้งก่อนตามเลขเดือนก่อน';

// เลขมิเตอร์เป็น Decimal(10,2) — เทียบที่ 2 ตำแหน่งกัน float คลาดเคลื่อน
const sameReading = (a: number, b: number) => roundMoney(a, 2) === roundMoney(b, 2);

// ห่วงโซ่เลขมิเตอร์เป็นของ server: เลขครั้งก่อน = เลขเดือนนี้ของแถว active ล่าสุดก่อนหน้า; มีแค่เลขแรกของห้อง/ประเภทที่เจ้าของกรอกเอง
// pure — ไม่มี dependency ดู docs/fix/meter/meter-reading-correction.md Rule A/C/D (และจุดเสียบ Phase 2 "ตั้งเลขตั้งต้นใหม่")
export class MeterChainService {
    // Rule A — หน้า Meter: มีเลขก่อนหน้า → ค่าของ server เท่านั้น (ค่าจากหน้าเว็บไม่ตรง = หน้าเก่า → ปฏิเสธ ไม่เขียนทับเงียบๆ)
    public resolvePrevReading(clientPrev: number, previous: Pick<MeterChainReading, 'currReading'> | null): number {
        if (!previous) return clientPrev;
        if (!sameReading(clientPrev, previous.currReading)) throw new MeterPrevReadingMismatchError();
        return previous.currReading;
    }

    // Rule D — Edit Invoice: เลขแรกแก้ได้อิสระ; นอกนั้นคงเดิม หรือกลับไปเท่าเลขก่อนหน้า (ซ่อมห่วงที่ขาดอยู่แล้ว) เท่านั้น
    public assertPrevChange(existingPrev: number, newPrev: number, previous: Pick<MeterChainReading, 'currReading'> | null): void {
        if (!previous) return;
        if (sameReading(newPrev, existingPrev) || sameReading(newPrev, previous.currReading)) return;
        throw new MeterPrevReadingLockedError();
    }

    // Rule C — เลขเดือนนี้เปลี่ยน → แถว correction ของเลขถัดไป (prev = เลขใหม่, อัตรา/เดือนเดิม) หรือ null ถ้าไม่ต้องเลื่อน
    public cascade(newCurr: number, next: MeterChainReading | null, actorId: string): Omit<MeterRecordProps, 'id'> | null {
        if (!next || sameReading(next.prevReading, newCurr)) return null;
        if (next.currReading < newCurr) throw new MeterNextReadingBelowError();
        return {
            roomId: next.roomId,
            workSpaceId: next.workSpaceId,
            type: next.type,
            prevReading: newCurr,
            currReading: next.currReading,
            unitPrice: next.unitPrice,
            totalAmount: roundMoney((next.currReading - newCurr) * next.unitPrice, 2),
            cycleMonth: next.cycleMonth,
            cycleYear: next.cycleYear,
            isActive: true,
            reason: REASON_CHAIN_CASCADE,
            referenceId: next.id,
            actorId,
        };
    }
}
