import {calendarMonthPeriod, IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {
    BillingCalculationService,
    ComputedInvoiceData,
    mergeMeterReadingsIntoRooms,
} from "@/server/billing/domain/services/billingCalculation.service";
import {DraftInvoiceSnapshot, InvoiceStaleDraftFinder} from "@/server/billing/domain/services/invoiceStaleDraft.service";
import {InvoiceDraftStaleError} from "@/server/billing/domain/errors/billing.error";

export interface StaleDraft {
    invoiceId: string;
    roomId: string;
    billingCycleId: string;
    expected: ComputedInvoiceData;
}

// คำนวณบิลร่างของรอบใหม่ครั้งเดียวทั้งรอบ (batch ไม่วนต่อห้อง) ด้วยวิธีเดียวกับ InvoiceBatchCreateOrchestrator แล้วให้
// InvoiceStaleDraftFinder เทียบ — ใช้ร่วมกันโดย guard เผยแพร่, หน้า billing และ "สร้างบิลร่างใหม่" (docs/fix/billing/rate-change-flow.md Rule E/H)
export class InvoiceStaleDraftCheck {
    constructor(
        private readonly billingCycleRepository: Pick<IBillingCycleRepository, 'findByMonth' | 'fetchGenerationData'>,
        private readonly roomRepository: Pick<IRoomRepository, 'findLiveRentsByWorkSpaceId'>,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly billingCalculationService: BillingCalculationService,
        private readonly finder: InvoiceStaleDraftFinder,
    ) {
    }

    // invoiceIds = ตรวจเฉพาะบิลเหล่านี้ (เผยแพร่รายห้อง) — ไม่ส่ง = ทุกบิลร่างของรอบ
    async findStale(workSpaceId: string, cycleMonth: number, cycleYear: number, invoiceIds?: string[]): Promise<StaleDraft[]> {
        const cycle = await this.billingCycleRepository.findByMonth(workSpaceId, cycleMonth, cycleYear);
        const drafts: DraftInvoiceSnapshot[] = (cycle?.invoices ?? [])
            .filter((invoice) => invoice.status === 'DRAFT' && invoice.id && (!invoiceIds || invoiceIds.includes(invoice.id)))
            .map((invoice) => ({id: invoice.id!, roomId: invoice.roomId, grandTotal: invoice.grandTotal, items: invoice.items ?? []}));
        if (!cycle || drafts.length === 0) return [];

        const roomIds = drafts.map((draft) => draft.roomId);
        const rooms = await this.roomRepository.findLiveRentsByWorkSpaceId(workSpaceId, roomIds);
        const [data, meterReadings] = await Promise.all([
            this.billingCycleRepository.fetchGenerationData(workSpaceId, rooms, calendarMonthPeriod(cycleMonth, cycleYear)),
            this.meterReadingRepository.findByCycle(workSpaceId, roomIds, cycleMonth, cycleYear),
        ]);
        const computedByRoom = new Map(this.billingCalculationService
            .calculate({...data, rooms: mergeMeterReadingsIntoRooms(data.rooms, meterReadings)})
            .map((computed) => [computed.roomId, computed]));

        // ห้องที่ถูกลบไปแล้วไม่มีผลคำนวณ — ไม่ใช่เรื่องของบิลเก่า (ไม่นับ)
        return drafts.flatMap((draft) => {
            const computed = computedByRoom.get(draft.roomId);
            if (!computed) return [];
            return this.finder.isStale(draft, computed)
                ? [{invoiceId: draft.id, roomId: draft.roomId, billingCycleId: cycle.id!, expected: computed}]
                : [];
        });
    }

    async assertFresh(workSpaceId: string, cycleMonth: number, cycleYear: number, invoiceIds?: string[]): Promise<void> {
        const stale = await this.findStale(workSpaceId, cycleMonth, cycleYear, invoiceIds);
        if (stale.length > 0) throw new InvoiceDraftStaleError();
    }
}
