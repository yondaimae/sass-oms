import {IMeterRecordRepository} from "@/server/meter/domain/repositories/meterRecord.repository";
import {MeterRecordUtilityType} from "@/server/meter/domain/entities/meterRecord.entity";
import {IUtilitySettingRepository} from "@/server/meter/domain/contracts/utilitySetting.repository";
import {IRoomRepository} from "@/server/meter/domain/contracts/rooms.repository";
import {
    MeterRecordAlreadyExistError,
    MeterRecordRoomNotFoundError,
    MeterUtilityRateNotConfiguredError,
} from "@/server/meter/domain/errors/meter.error";

export interface MeterRecordCreateForInvoiceCommand {
    roomId: string;
    type: MeterRecordUtilityType;
    prevReading: number;
    currReading: number;
    cycleMonth: number;
    cycleYear: number;
    actorId: string;
    workSpaceId: string;
}

export class MeterRecordCreateForInvoiceOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: MeterRecordCreateForInvoiceCommand): Promise<{ sourceId: string; amount: number }> {
        // ห้องต้องอยู่ใน workspace เดียวกัน — แทน FK MeterReading → Room ที่ถูกถอด (phase 4)
        const [roomId] = await this.roomRepository.findExistByIds([command.roomId], command.workSpaceId);
        if (!roomId) throw new MeterRecordRoomNotFoundError();

        const exists = await this.meterRecordRepository.findExistByCycle(
            command.roomId,
            command.cycleMonth,
            command.cycleYear,
            command.type,
        );
        if (exists) throw new MeterRecordAlreadyExistError();

        // ราคาต่อหน่วยไม่ใช่ input ที่ผู้ใช้กรอกเอง — ใช้ค่าที่ตั้งไว้ที่ Settings > Utility Rates เสมอ
        // (เหมือน MeterRecordCreateOrchestrator ของหน้า Meter Record ปกติ) ถ้ายังไม่ตั้งค่าไว้ ให้ hard error
        // แทนการ fallback เป็น 0 เงียบๆ เพราะจะทำให้ยอดบิลผิดโดยไม่มีใครรู้
        // อัตราของเดือนของเลข ดู docs/fix/billing/rate-change-flow.md Rule B
        const setting = await this.utilitySettingRepository.findForCycle(command.workSpaceId, command.type, command.cycleMonth, command.cycleYear);
        if (!setting) throw new MeterUtilityRateNotConfiguredError();

        return this.meterRecordRepository.createForInvoice({...command, unitPrice: setting.unitPrice});
    }
}
