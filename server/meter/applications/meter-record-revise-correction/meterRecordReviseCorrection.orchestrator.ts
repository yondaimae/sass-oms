import {
    IMeterRecordRepository,
    meterChainKey,
    MeterCorrectionLog,
} from "@/server/meter/domain/repositories/meterRecord.repository";
import {IRoomRepository} from "@/server/meter/domain/contracts/rooms.repository";
import {MeterRecordNotFoundError} from "@/server/meter/domain/errors/meter.error";
import {MeterEditableGuardService} from "@/server/meter/domain/services/meterEditableGuard.service";
import {MeterChainService} from "@/server/meter/domain/services/meterChain.service";
import {planMeterCascades, writeMeterCascades} from "@/server/meter/applications/meter-chain/meterChainCascade";

export interface MeterRecordReviseCorrectionCommand {
    previousSourceId: string;
    newPrevReading: number;
    newCurrReading: number;
    actorId: string;
    workSpaceId: string;
}

export interface MeterRecordReviseCorrectionResult {
    sourceId: string;
    amount: number;
    corrections: MeterCorrectionLog[];
}

export class MeterRecordReviseCorrectionOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly roomRepository: IRoomRepository,
        // อ่านบิล live ของเดือนของเลขถัดไป (ผ่าน billing Public Service นอก tx) ก่อนเลื่อนเลขครั้งก่อน (BR-58)
        private readonly meterEditableGuard: MeterEditableGuardService,
        private readonly meterChain: MeterChainService = new MeterChainService(),
    ) {
    }

    // ทาง Edit Invoice (บิลเผยแพร่แล้วยังไม่จ่าย) — อยู่ใน tx ของ billing; ห่วงโซ่ตาม docs/fix/meter/meter-reading-correction.md Rule D
    async execute(command: MeterRecordReviseCorrectionCommand): Promise<MeterRecordReviseCorrectionResult> {
        const {previousSourceId, workSpaceId, ...revision} = command;
        const existing = await this.meterRecordRepository.findLiveById(previousSourceId, workSpaceId);
        if (!existing) throw new MeterRecordNotFoundError();

        // ห้ามแก้มิเตอร์ของห้องที่ถูกลบ — เดิม join room.deletedAt ใน repository (phase 4, docs/fix/architecture/phase4-meter-boundary.md)
        const [liveRoomId] = await this.roomRepository.findExistByIds([existing.roomId], workSpaceId);
        if (!liveRoomId) throw new MeterRecordNotFoundError();

        const neighbours = await this.meterRecordRepository.findChainNeighbours(
            workSpaceId, [existing.roomId], existing.cycleMonth, existing.cycleYear,
        );
        const chain = neighbours.get(meterChainKey(existing.roomId, existing.type));
        // เลขครั้งก่อนของเลขที่ไม่ใช่เลขแรก = เลขของเดือนก่อน — แก้ได้แค่กลับไปเท่าเลขนั้น
        this.meterChain.assertPrevChange(existing.prevReading, revision.newPrevReading, chain?.previous ?? null);
        // ตรวจเดือนของเลขถัดไปก่อนเขียนอะไรเลย
        const cascadePlan = await planMeterCascades(this.meterChain, this.meterEditableGuard, workSpaceId, revision.actorId, [
            {newCurr: revision.newCurrReading, next: chain?.next ?? null},
        ]);

        const revised = await this.meterRecordRepository.reviseCorrection(existing, {...revision, workSpaceId});
        const cascaded = await writeMeterCascades(this.meterRecordRepository, cascadePlan);

        return {
            ...revised,
            corrections: [
                {
                    meterReadingId: revised.sourceId,
                    replacedId: existing.id,
                    roomId: existing.roomId,
                    type: existing.type,
                    cycleMonth: existing.cycleMonth,
                    cycleYear: existing.cycleYear,
                    cascade: false,
                    before: {prevReading: existing.prevReading, currReading: existing.currReading, totalAmount: existing.totalAmount},
                    after: {prevReading: revision.newPrevReading, currReading: revision.newCurrReading, totalAmount: revised.amount},
                },
                ...cascaded,
            ],
        };
    }
}
