import {SetupCompleteGuard} from "@/server/billing/applications/setup-complete-guard/setupCompleteGuard.service";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {BillingCalculationService, mergeMeterReadingsIntoRooms} from "@/server/billing/domain/services/billingCalculation.service";
import {IBillingConfigRepository} from "@/server/billing/domain/contracts/billingConfig.repository";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {calendarMonthPeriod} from "@/server/billing/domain/repositories/billingCycle.repository";
import {InvoiceRegenerateCommand} from "@/server/billing/applications/dto/invoiceBatch.dto";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {isCycleOpen} from "@/server/share/libs/billingMonth";
import {
    BillingCycleNotDraftError,
    BillingCycleNotFoundError,
    BillingWindowNotOpenError,
    InvoiceAlreadyExistError,
} from "@/server/billing/domain/errors/billing.error";

export class InvoiceRegenerateOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCalculationService: BillingCalculationService,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly setupGuard: Pick<SetupCompleteGuard, 'assertComplete'>,
    ) {
    }

    public async execute(command: InvoiceRegenerateCommand, actorId: string): Promise<BillingCycleEntity> {
        const workSpaceId = command.workSpaceId as string;
        // BR-40 — ตั้งค่าครั้งแรกไม่ครบ ออกบิลไม่ได้ (กันที่ server ไม่ใช่แค่ redirect)
        await this.setupGuard.assertComplete(workSpaceId);

        const cycle = await this.billingCycleRepository.detail(command.billingCycleId, workSpaceId);
        if (!cycle) {
            throw new BillingCycleNotFoundError();
        }

        // เดือนของรอบเปิดตั้งแต่วันตัดรอบของเดือนนั้น ดู docs/fix/billing/record-and-bill-after-cutoff.md
        const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
        if (!isCycleOpen(cutOffDay, cycle.cycleMonth, cycle.cycleYear, new Date())) {
            throw new BillingWindowNotOpenError();
        }
        if (cycle.status !== 'DRAFT') {
            throw new BillingCycleNotDraftError();
        }

        const existingInvoice = await this.invoiceRepository.findByRoomAndCycle(
            command.roomId,
            command.billingCycleId,
        );
        if (existingInvoice) {
            throw new InvoiceAlreadyExistError();
        }

        const month = cycle.startDate.getMonth() + 1;
        const year = cycle.startDate.getFullYear();

        // ห้องที่ live + ค่าเช่ามาจาก RoomPublicService (phase 5b)
        const rooms = await this.roomRepository.findLiveRentsByWorkSpaceId(workSpaceId, [command.roomId]);
        const data = await this.billingCycleRepository.fetchGenerationData(workSpaceId, rooms, calendarMonthPeriod(month, year));
        const meterReadings = await this.meterReadingRepository.findByCycle(workSpaceId, [command.roomId], month, year);
        const mergedRooms = mergeMeterReadingsIntoRooms(data.rooms, meterReadings);

        const computedInvoices = this.billingCalculationService.calculate({...data, rooms: mergedRooms});

        const updatedCycle = await this.billingCycleRepository.appendInvoicesToCycle(
            command.billingCycleId,
            workSpaceId,
            computedInvoices,
            actorId,
            'INVOICE_REGENERATE',
        );
        if (!updatedCycle) {
            throw new BillingCycleNotFoundError();
        }
        return updatedCycle;
    }
}
