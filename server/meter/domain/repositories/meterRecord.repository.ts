import {MeterRecordEntity, MeterRecordUtilityType} from "@/server/meter/domain/entities/meterRecord.entity";
import {IResponseListMeterRecord, RequestListMeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";

// แถวมิเตอร์ที่จะถูกแก้ (revise) — orchestrator ตรวจห้องผ่าน RoomPublicService ระหว่างอ่านกับเขียน (phase 4)
export interface MeterRecordRevisionSource {
    id: string;
    roomId: string;
    workSpaceId: string;
    type: MeterRecordUtilityType;
    unitPrice: number;
    cycleMonth: number;
    cycleYear: number;
    // ค่าเดิมของแถว — ใช้ตรวจห่วงโซ่ (Rule D) และ log ค่าเก่า (BR-56) ดู docs/fix/meter/meter-reading-correction.md
    prevReading: number;
    currReading: number;
    totalAmount: number;
}

// แถว active ของห้อง/ประเภทหนึ่งในห่วงโซ่เลขมิเตอร์ — docs/fix/meter/meter-reading-correction.md
export interface MeterChainReading {
    id: string;
    roomId: string;
    workSpaceId: string;
    type: MeterRecordUtilityType;
    prevReading: number;
    currReading: number;
    unitPrice: number;
    totalAmount: number;
    cycleMonth: number;
    cycleYear: number;
}

// previous = แถว active ล่าสุดก่อนเดือนที่ขอ (ไม่มี = เลขแรกของห้อง/ประเภท), next = แถว active แรกหลังเดือนที่ขอ
export interface MeterChainNeighbours {
    previous: MeterChainReading | null;
    next: MeterChainReading | null;
}

// key = `${roomId}-${type}` (แบบเดียวกับ previousActiveMap ของ MeterRecordCreateOrchestrator)
export type MeterChainNeighbourMap = Map<string, MeterChainNeighbours>;

export const meterChainKey = (roomId: string, type: MeterRecordUtilityType) => `${roomId}-${type}`;

// ค่าก่อน/หลังของทุกแถวที่ถูกแทนที่ (รวมแถวเดือนถัดไปที่ระบบเลื่อนเลขครั้งก่อนให้) — log ลง AuditLog ตาม BR-56
export interface MeterCorrectionValues {
    prevReading: number;
    currReading: number;
    totalAmount: number;
}

export interface MeterCorrectionLog {
    meterReadingId: string;
    replacedId: string;
    roomId: string;
    type: MeterRecordUtilityType;
    cycleMonth: number;
    cycleYear: number;
    cascade: boolean;
    before: MeterCorrectionValues;
    after: MeterCorrectionValues;
}

// เลขของเดือนหนึ่งที่การเปลี่ยนอัตราจะคิดราคาใหม่ — ห้องใน excludeRoomIds (บิลเผยแพร่แล้ว) ไม่ถูกแตะ
// ดู docs/fix/billing/rate-change-flow.md Rule A
export interface MeterRepriceScope {
    workSpaceId: string;
    type: MeterRecordUtilityType;
    cycleMonth: number;
    cycleYear: number;
    newPrice: number;
    excludeRoomIds: string[];
}

export interface IMeterRecordRepository {
    create(data: MeterRecordEntity): Promise<MeterRecordEntity | null>;

    createManyMeterRecord(data: MeterRecordEntity[]): Promise<MeterRecordEntity[] | null>;

    // roomIds = ห้องที่ยัง live ของ workspace (จาก RoomPublicService) — มิเตอร์ของห้องที่ถูกลบไม่ถูกคืน
    list(request: RequestListMeterRecordCommand, roomIds: string[]): Promise<IResponseListMeterRecord>;

    findExistByCycle(roomId: string, cycleMonth: number, cycleYear: number, type: string): Promise<boolean>;

    findActiveByCycle(
        workSpaceId: string,
        cycleMonth: number,
        cycleYear: number,
    ): Promise<{ id: string; roomId: string; type: "ELECTRIC" | "WATER"; prevReading: number; currReading: number; totalAmount: number }[]>;

    findChainNeighbours(workSpaceId: string, roomIds: string[], cycleMonth: number, cycleYear: number): Promise<MeterChainNeighbourMap>;

    deactivateByIds(ids: string[]): Promise<void>;

    // เดือนล่าสุดที่มีเลข active ของประเภทนั้น (D1 ของ docs/fix/billing/rate-change-flow.md)
    findLatestActiveCycle(workSpaceId: string, type: MeterRecordUtilityType): Promise<{ cycleMonth: number; cycleYear: number } | null>;

    findActiveByCycleAndType(workSpaceId: string, type: MeterRecordUtilityType, cycleMonth: number, cycleYear: number): Promise<MeterRecordEntity[]>;

    findByCycle(workSpaceId: string, roomId: string[], cycleMonth: number, cycleYear: number): Promise<{
        id?: string;
        roomId: string;
        type: "ELECTRIC" | "WATER";
        prevReading: number;
        currReading: number;
        unitPrice: number;
        totalAmount?: number;
        cycleMonth: number;
        cycleYear: number;
        isActive?: boolean;
        reason: string;
        referenceId: string | null;
        createdAt?: Date;
        updatedAt?: Date;
        deletedAt?: Date | null;
    }[]>

    findLiveById(id: string, workSpaceId: string): Promise<MeterRecordRevisionSource | null>;

    reviseCorrection(existing: MeterRecordRevisionSource, command: {
        newPrevReading: number;
        newCurrReading: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    createForInvoice(command: {
        roomId: string;
        type: MeterRecordUtilityType;
        prevReading: number;
        currReading: number;
        unitPrice: number;
        cycleMonth: number;
        cycleYear: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;
}
