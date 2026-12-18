import {UtilitySettingType} from "@/server/billing/domain/entities/utilitySetting.entity";
import {IResponseAttentionItem} from "@/server/billing/applications/dto/dashboardAttention.dto";

export interface DashboardAttentionInput {
    // เดือนเป้าหมาย + เปิดจดมิเตอร์/ออกบิลได้แล้วหรือยัง — orchestrator เลือกด้วย isCycleOpen (server/share/libs/billingMonth.ts)
    // ดู docs/fix/billing/record-and-bill-after-cutoff.md
    cycleMonth: number;
    cycleYear: number;
    isCycleOpen: boolean;
    occupiedRoomIds: string[];
    // type ที่มี UtilitySetting active — ห้องต้องมีเลขมิเตอร์ครบทุก type ในนี้ถึงจะนับว่าจดแล้ว
    requiredUtilityTypes: UtilitySettingType[];
    meterReadings: { roomId: string; type: UtilitySettingType }[];
    hasCurrentCycle: boolean;
    overdue: { count: number; amount: number };
    draftCount: number;
}

// คำนวณรายการ "ต้องดำเนินการ" จาก snapshot ของ state ปัจจุบัน — pure ไม่มี dependency
// ดู docs/feature/dashboard/needs-attention.md
export class DashboardAttentionService {
    public evaluate(input: DashboardAttentionInput): IResponseAttentionItem[] {
        const items: IResponseAttentionItem[] = [];

        if (input.overdue.count > 0) {
            items.push({type: 'OVERDUE_INVOICES', count: input.overdue.count, amount: input.overdue.amount});
        }

        // เตือนเฉพาะตอนที่ทำได้จริง (เงื่อนไขเดียวกับ guard ของ meter/invoice)
        const needsCurrentCycle = input.isCycleOpen && !input.hasCurrentCycle && input.occupiedRoomIds.length > 0;
        const month = {cycleMonth: input.cycleMonth, cycleYear: input.cycleYear};

        if (needsCurrentCycle && input.requiredUtilityTypes.length > 0) {
            const recorded = new Set(input.meterReadings.map((r) => `${r.roomId}:${r.type}`));
            const missingRooms = input.occupiedRoomIds.filter((roomId) =>
                input.requiredUtilityTypes.some((type) => !recorded.has(`${roomId}:${type}`)));
            if (missingRooms.length > 0) {
                items.push({type: 'METER_MISSING', count: missingRooms.length, ...month});
            }
        }

        if (needsCurrentCycle) {
            items.push({type: 'CYCLE_NOT_GENERATED', count: 1, ...month});
        }

        if (input.draftCount > 0) {
            items.push({type: 'DRAFT_INVOICES', count: input.draftCount});
        }

        return items;
    }
}
