import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {
    BillingCalculationService,
    mergeMeterReadingsIntoRooms,
    UtilityType,
} from "@/server/billing/domain/services/billingCalculation.service";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {calendarMonthPeriod} from "@/server/billing/domain/repositories/billingCycle.repository";
import {InvoicePreviewCommand, IResponseInvoicePreview} from "@/server/billing/applications/dto/invoicePreview.dto";
import {IResponseInvoice} from "@/server/billing/applications/dto/billingCycle.dto";

export class InvoicePreviewOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCalculationService: BillingCalculationService,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: InvoicePreviewCommand): Promise<IResponseInvoicePreview> {
        const workSpaceId = command.workSpaceId as string;

        const cycle = await this.billingCycleRepository.findByMonth(workSpaceId, command.month, command.year);

        if (cycle?.id) {
            const invoice = await this.invoiceRepository.findByRoomAndCycle(command.roomId, cycle.id);
            if (invoice) {
                return {mode: 'FINALIZED', invoice: invoice.toJSON() as IResponseInvoice};
            }
        }

        // ห้องที่ live + ค่าเช่ามาจาก RoomPublicService (phase 5b) — ห้องที่ถูกลบได้ preview ว่าง เหมือนเดิม
        const rooms = await this.roomRepository.findLiveRentsByWorkSpaceId(workSpaceId, [command.roomId]);
        const data = await this.billingCycleRepository.fetchGenerationData(
            workSpaceId,
            rooms,
            calendarMonthPeriod(command.month, command.year),
        );
        const meterReadings = await this.meterReadingRepository.findByCycle(workSpaceId, [command.roomId], command.month, command.year);
        const mergedRooms = mergeMeterReadingsIntoRooms(data.rooms, meterReadings);

        // Live preview: always show both utility types — missing readings appear as 0 placeholders so the
        // frontend can distinguish "not yet recorded" from "recorded, amount happens to be 0". Use type as id.
        const allUtilityTypes: UtilityType[] = ['ELECTRIC', 'WATER'];
        const paddedRooms = mergedRooms.map((room) => {
            if (room.roomId !== command.roomId) return room;
            const meterReadingsWithPlaceholders = [...room.meterReadings];
            for (const type of allUtilityTypes) {
                if (!meterReadingsWithPlaceholders.some((r) => r.type === type)) {
                    meterReadingsWithPlaceholders.push({id: type, type, totalAmount: 0, isActive: false});
                }
            }
            return {...room, meterReadings: meterReadingsWithPlaceholders};
        });

        const computed = this.billingCalculationService.calculate({...data, rooms: paddedRooms});
        const roomResult = computed[0] ?? {roomId: command.roomId, grandTotal: 0, items: []};

        const liveInvoice: IResponseInvoice = {
            roomId: roomResult.roomId,
            grandTotal: roomResult.grandTotal,
            status: 'DRAFT',
            items: roomResult.items,
        };

        return {mode: 'LIVE_PREVIEW', invoice: liveInvoice};
    }
}
