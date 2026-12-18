import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {DashboardAttentionService} from "@/server/billing/domain/services/dashboardAttention.service";
import {UtilitySettingType} from "@/server/billing/domain/entities/utilitySetting.entity";
import {IResponseAttentionItem} from "@/server/billing/applications/dto/dashboardAttention.dto";
import {currentCycle, isCycleOpen, previousMonth} from "@/server/share/libs/billingMonth";

const UTILITY_TYPES: UtilitySettingType[] = ['ELECTRIC', 'WATER'];

export class DashboardAttentionReadOrchestrator {
    constructor(
        private readonly invoiceRepository: IInvoiceRepository,
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly dashboardAttentionService: DashboardAttentionService,
    ) {
    }

    // เดือนเป้าหมาย: เดือนนี้ถ้าถึงวันตัดรอบแล้ว ไม่งั้นเดือนก่อน (ตัดรอบไปแล้วและอาจยังไม่ออกบิล) — กติกาเดียวกับ guard ของ meter/invoice
    // และเดือนเริ่มต้นของหน้าจดมิเตอร์/หน้าบิล ดู docs/fix/billing/record-and-bill-after-cutoff.md
    public async execute(workSpaceId: string, today: Date = new Date()): Promise<IResponseAttentionItem[]> {
        const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
        const current = currentCycle(today);
        const {cycleMonth, cycleYear} = isCycleOpen(cutOffDay, current.cycleMonth, current.cycleYear, today)
            ? current
            : previousMonth(current.cycleMonth, current.cycleYear);
        // เดือนเป้าหมายเปิดแล้วเสมอ (เดือนนี้ที่ถึงตัดรอบ หรือเดือนก่อนที่ตัดรอบไปแล้ว) — ยกเว้นยังไม่ตั้งค่า BillingConfig (cutOffDay 0) ไม่เตือน
        const isOpen = cutOffDay > 0;
        // BillingCycle.dueDate เป็น @db.Date (เที่ยงคืน UTC) — ครบกำหนดวันนี้ยังไม่นับว่าเลยกำหนด
        const startOfToday = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));

        const [occupiedRooms, cycleStatus, overdue, draftCount, ...utilitySettings] = await Promise.all([
            this.roomRepository.findOccupiedByIds([], workSpaceId),
            this.billingCycleRepository.findCycleStatus(workSpaceId, cycleMonth, cycleYear),
            this.invoiceRepository.aggregateOverdue(workSpaceId, startOfToday),
            this.invoiceRepository.countDraft(workSpaceId),
            // วนแค่ 2 ค่าตายตัว (ELECTRIC/WATER) — ไม่ใช่ N+1 ตามข้อยกเว้นใน CLAUDE.md
            ...UTILITY_TYPES.map((type) => this.utilitySettingRepository.findForCycle(workSpaceId, type, cycleMonth, cycleYear)),
        ]);

        const occupiedRoomIds = occupiedRooms.flatMap((room) => (room.id ? [room.id] : []));
        const requiredUtilityTypes = UTILITY_TYPES.filter((_, index) => utilitySettings[index] !== null);
        const hasCurrentCycle = cycleStatus !== null;

        const shouldReadMeters = isOpen && !hasCurrentCycle && occupiedRoomIds.length > 0 && requiredUtilityTypes.length > 0;
        const meterReadings = shouldReadMeters
            ? await this.meterReadingRepository.findByCycle(workSpaceId, occupiedRoomIds, cycleMonth, cycleYear)
            : [];

        return this.dashboardAttentionService.evaluate({
            cycleMonth,
            cycleYear,
            isCycleOpen: isOpen,
            occupiedRoomIds,
            requiredUtilityTypes,
            meterReadings,
            hasCurrentCycle,
            overdue,
            draftCount,
        });
    }
}
