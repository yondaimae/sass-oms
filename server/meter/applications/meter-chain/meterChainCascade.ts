import {
    IMeterRecordRepository,
    MeterChainReading,
    MeterCorrectionLog,
} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterRecordEntity} from "@/server/meter/domain/entities/meterRecord.entity";
import {MeterChainService} from "@/server/meter/domain/services/meterChain.service";
import {MeterEditableGuardService} from "@/server/meter/domain/services/meterEditableGuard.service";
import {MeterLaterMonthBilledError, MeterRecordBatchCreatedError} from "@/server/meter/domain/errors/meter.error";

export interface MeterCascadePlan {
    entities: MeterRecordEntity[];
    replaced: MeterChainReading[];
}

// เลขเดือนนี้เปลี่ยน → เลื่อนเลขครั้งก่อนของเลขถัดไป (BR-58) — ตรวจทุกอย่างก่อน (ยังไม่เขียน) ให้ผู้เรียกปฏิเสธทั้งคำขอได้ก่อนแตะ DB
// เดือนของเลขถัดไปมีบิล live (รวมบิลร่าง) → MeterLaterMonthBilledError ดู docs/fix/meter/meter-reading-correction.md Rule C/D
export async function planMeterCascades(
    chain: MeterChainService,
    guard: MeterEditableGuardService,
    workSpaceId: string,
    actorId: string,
    items: { newCurr: number; next: MeterChainReading | null }[],
): Promise<MeterCascadePlan> {
    const planned = items.flatMap(({newCurr, next}) => {
        const props = chain.cascade(newCurr, next, actorId);
        return props && next ? [{props, next}] : [];
    });
    if (planned.length === 0) return {entities: [], replaced: []};

    // เดือนของเลขถัดไปมีไม่กี่เดือน (ปกติ 1) — อ่านครั้งเดียวต่อเดือน ไม่ใช่ต่อห้อง
    const months = [...new Set(planned.map(({next}) => `${next.cycleYear}-${next.cycleMonth}`))];
    for (const month of months) {
        const [cycleYear, cycleMonth] = month.split('-').map(Number);
        const locked = new Set(await guard.findLockedRoomIds(workSpaceId, cycleMonth, cycleYear));
        const hit = planned.some(({next}) => next.cycleYear === cycleYear && next.cycleMonth === cycleMonth && locked.has(next.roomId));
        if (hit) throw new MeterLaterMonthBilledError();
    }

    return {
        entities: planned.map(({props}) => MeterRecordEntity.create(props)),
        replaced: planned.map(({next}) => next),
    };
}

// เขียนแถวที่เลื่อนแล้ว + ปิดแถวเดิมครั้งเดียว (ผู้เรียกอยู่ใน transaction) แล้วคืนค่าก่อน/หลังสำหรับ audit
export async function writeMeterCascades(repository: IMeterRecordRepository, plan: MeterCascadePlan): Promise<MeterCorrectionLog[]> {
    if (plan.entities.length === 0) return [];
    const created = await repository.createManyMeterRecord(plan.entities);
    if (created === null) throw new MeterRecordBatchCreatedError();
    await repository.deactivateByIds(plan.replaced.map((row) => row.id));

    // จับคู่ผลลัพธ์กับแถวเดิมด้วย referenceId (natural key) ไม่ใช่ลำดับที่ createManyAndReturn คืน
    const byReference = new Map(created.map((entity) => [entity.referenceId, entity]));
    return plan.replaced.map((old) => {
        const entity = byReference.get(old.id)!;
        return {
            meterReadingId: entity.id as string,
            replacedId: old.id,
            roomId: old.roomId,
            type: old.type,
            cycleMonth: old.cycleMonth,
            cycleYear: old.cycleYear,
            cascade: true,
            before: {prevReading: old.prevReading, currReading: old.currReading, totalAmount: old.totalAmount},
            after: {prevReading: entity.prevReading, currReading: entity.currReading, totalAmount: entity.totalAmount as number},
        };
    });
}
