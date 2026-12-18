import {computeDueDate} from "@/server/billing/domain/services/paymentDue.policy";
import {SetupCompleteGuard} from "@/server/billing/applications/setup-complete-guard/setupCompleteGuard.service";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {BillingCalculationService, mergeMeterReadingsIntoRooms} from "@/server/billing/domain/services/billingCalculation.service";
import {BillingPeriodCalculationService} from "@/server/billing/domain/services/billingPeriod.service";
import {IBillingConfigRepository} from "@/server/billing/domain/contracts/billingConfig.repository";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {calendarMonthPeriod} from "@/server/billing/domain/repositories/billingCycle.repository";
import {InvoiceBatchCreateCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {BillingCycleNotFoundError, BillingWindowNotOpenError,} from "@/server/billing/domain/errors/billing.error";
import {isCycleOpen} from "@/server/share/libs/billingMonth";

export class InvoiceBatchCreateOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCalculationService: BillingCalculationService,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly billingPeriodCalculationService: BillingPeriodCalculationService,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly setupGuard: Pick<SetupCompleteGuard, 'assertComplete'>,
    ) {
    }

    public async execute(command: InvoiceBatchCreateCommand, actorId: string): Promise<BillingCycleEntity> {
        const workSpaceId = command.workSpaceId as string;
        // BR-40 — ตั้งค่าครั้งแรกไม่ครบ ออกบิลไม่ได้ (กันที่ server ไม่ใช่แค่ redirect)
        await this.setupGuard.assertComplete(workSpaceId);
        const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
        // เดือนที่ออกบิลเปิดตั้งแต่วันตัดรอบของเดือนนั้น ดู docs/fix/billing/record-and-bill-after-cutoff.md
        if (!isCycleOpen(cutOffDay, command.cycleMonth, command.cycleYear, new Date())) {
            throw new BillingWindowNotOpenError();
        }
        // BR-60 — 1 หอ 1 รอบต่อเดือน: มีรอบของเดือนนี้แล้วใช้รอบนั้นเสมอ (ไม่คำนวณวันใหม่ — วันที่คำนวณได้อาจต่างจากเดิม
        // เมื่อรอบก่อนหน้าเปลี่ยน) ยังไม่มีค่อยคำนวณวันต่อจากรอบก่อนหน้า ดู docs/fix/business-rules/phase1-br-fixes.md
        const cycle = await this.billingCycleRepository.findByMonth(workSpaceId, command.cycleMonth, command.cycleYear)
            ?? await this.createCycleForMonth(workSpaceId, cutOffDay, command.cycleMonth, command.cycleYear, actorId);

        // ไม่ guard cycle.status อีกต่อไป — lock อยู่ที่ invoice ต่อห้องผ่าน eligibleRoomIds filter ด้านล่าง
        // เท่านั้น (ห้องที่มี invoice ในรอบนี้แล้วจะไม่ถูกแตะ ไม่ว่า cycle จะ DRAFT/PUBLISHED/PAID) เพื่อให้
        // เพิ่ม invoice ห้องที่ตกหล่นเข้ารอบที่ publish/paid ไปแล้วได้ ดู
        // docs/feature/billing/allow-missed-room-invoice-after-publish.md
        const eligibleRoomIds: string[] = [];
        for (const roomId of command.roomIds) {
            const existing = await this.invoiceRepository.findByRoomAndCycle(roomId, cycle.id as string);
            if (!existing) {
                eligibleRoomIds.push(roomId);
            }
        }

        // ห้องที่ live + ค่าเช่ามาจาก RoomPublicService (phase 5b) — ห้องที่ถูกลบไม่ได้บิล
        const rooms = eligibleRoomIds.length
            ? await this.roomRepository.findLiveRentsByWorkSpaceId(workSpaceId, eligibleRoomIds)
            : [];
        const data = await this.billingCycleRepository.fetchGenerationData(
            workSpaceId,
            rooms,
            calendarMonthPeriod(command.cycleMonth, command.cycleYear),
        );
        const meterReadings = await this.meterReadingRepository.findByCycle(workSpaceId, eligibleRoomIds, command.cycleMonth, command.cycleYear);
        const mergedRooms = mergeMeterReadingsIntoRooms(data.rooms, meterReadings);

        const computedInvoices = this.billingCalculationService.calculate({...data, rooms: mergedRooms});

        const updatedCycle = await this.billingCycleRepository.appendInvoicesToCycle(
            cycle.id as string,
            workSpaceId,
            computedInvoices,
            actorId,
            'INVOICE_BATCH_CREATE',
        );
        if (!updatedCycle) {
            throw new BillingCycleNotFoundError();
        }
        return updatedCycle;
    }

    private async createCycleForMonth(workSpaceId: string, cutOffDay: number, cycleMonth: number, cycleYear: number, actorId: string): Promise<BillingCycleEntity> {
        const previousCycle = await this.billingCycleRepository.findPreviousCycle(workSpaceId, cycleMonth, cycleYear);
        const {startDate, endDate} = this.billingPeriodCalculationService.compute({
            cutOffDay,
            cycleMonth,
            cycleYear,
            lastBillingCycleEndDate: previousCycle?.endDate ?? null,
        });
        const dueDate = computeDueDate(new Date());
        return this.billingCycleRepository.findOrCreateForMonth(workSpaceId, cycleMonth, cycleYear, {startDate, endDate, dueDate}, actorId);
    }
}
