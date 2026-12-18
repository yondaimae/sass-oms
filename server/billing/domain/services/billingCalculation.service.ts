import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {AdjustmentType} from "@/server/billing/domain/entities/adjustment.entity";
import {CommonExpenseMethod} from "@/server/billing/domain/entities/commonExpense.entity";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {floorBaht} from "@/server/share/libs/money";

export type UtilityType = 'ELECTRIC' | 'WATER';

const UTILITY_LABEL: Record<UtilityType, string> = {
    ELECTRIC: 'ค่าไฟฟ้า',
    WATER: 'ค่าน้ำประปา',
};

export interface RoomGenerationData {
    roomId: string;
    baseRent: number;
    meterReadings: { id: string; type: UtilityType; totalAmount: number, isActive: boolean }[];
    subscriptions: { id: string; name: string; amount: number }[];
    adjustments: { id: string; name: string; amount: number; type: AdjustmentType }[];
    // deferredSourceId: มีค่าเมื่อแถวนี้เป็น "deferred carry candidate" (SpecialCharge ที่ถูกเลื่อนจากงวดก่อน
    // ไม่ใช่แถวปกติที่ occurredAt อยู่ในช่วง cycle นี้) — persistGeneration ต้องสร้างแถว SpecialCharge ใหม่จาก
    // แถวนี้ก่อนใช้เป็น InvoiceItem.sourceId ดู docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.2
    specialCharges: { id: string; description: string; amount: number; deferredSourceId?: string }[];
}

export interface CommonExpenseGenerationData {
    id: string;
    name: string;
    amount: number;
    method: CommonExpenseMethod;
}

export interface BillingGenerationData {
    rooms: RoomGenerationData[];
    commonExpenses: CommonExpenseGenerationData[];
}

export interface ComputedInvoiceData {
    roomId: string;
    grandTotal: number;
    items: (InvoiceItemProps & { deferredSourceId?: string })[];
}

// ข้อมูลมิเตอร์ดิบจาก IMeterReadingRepository.findByCycle() (billing's own cross-domain contract, implement
// โดย meter's meterReadingPublicService — filter isActive:true ให้แล้วที่ meter เอง) — รูปร่างเป็น structural
// type ที่นี่แทนการ import contract ข้าม layer เพื่อให้ domain service นี้ยังเป็น pure function ไม่มี
// dependency ตามเดิม ดู docs/fix/billing/generation-and-revise-integrity.md Fix 2
export interface RawMeterReading {
    roomId: string;
    id?: string;
    type: UtilityType;
    totalAmount?: number;
    isActive?: boolean;
}

// รวม meterReadings (จาก meter domain, ดึงแยกนอก BillingCyclePrismaRepository แล้ว) เข้ากับ rooms ที่ fetch
// มาจาก generation-fetch method ทั้ง 3 ตัว — group ด้วย roomId เหมือน pattern เดิมที่
// BillingCycleOrchestrator.execute() ใช้อยู่แล้วสำหรับฝั่งอ่าน/แสดงผล ทำเป็น helper กลางเพราะ orchestrator ที่
// เรียกใช้มี 3 ตัว (invoicePreview/invoiceBatchCreate/invoiceRegenerate)
export function mergeMeterReadingsIntoRooms(
    rooms: RoomGenerationData[],
    meterReadings: RawMeterReading[],
): RoomGenerationData[] {
    const byRoom = new Map<string, RoomGenerationData['meterReadings']>();
    for (const reading of meterReadings) {
        if (!byRoom.has(reading.roomId)) byRoom.set(reading.roomId, []);
        byRoom.get(reading.roomId)!.push({
            id: reading.id ?? '',
            type: reading.type,
            totalAmount: reading.totalAmount ?? 0,
            isActive: reading.isActive ?? true,
        });
    }
    return rooms.map((room) => ({...room, meterReadings: byRoom.get(room.roomId) ?? []}));
}

export class BillingCalculationService {
    public calculate(data: BillingGenerationData): ComputedInvoiceData[] {
        return data.rooms.map((room) => this.calculateForRoom(room, data.commonExpenses));
    }

    private calculateForRoom(room: RoomGenerationData, commonExpenses: CommonExpenseGenerationData[]): ComputedInvoiceData {
        const items: (InvoiceItemProps & { deferredSourceId?: string })[] = [];

        items.push({
            name: 'ค่าเช่าห้อง',
            amount: room.baseRent,
            category: 'BASE_RENT',
            isActive: true,
            reason: REASON_INITIAL,
        });

        for (const reading of room.meterReadings) {
            items.push({
                name: UTILITY_LABEL[reading.type],
                amount: reading.totalAmount,
                category: 'UTILITY',
                sourceId: reading.id,
                isActive: reading.isActive,
                reason: REASON_INITIAL,
            });
        }

        for (const subscription of room.subscriptions) {
            items.push({
                name: subscription.name,
                amount: subscription.amount,
                category: 'SUBSCRIPTION',
                sourceId: subscription.id,
                isActive: true,
                reason: REASON_INITIAL,
            });
        }

        for (const expense of commonExpenses) {
            // APP-04a (D5) — รายการ 0 บาท (หอเก่าที่สร้างไว้เพื่อผ่านขั้นตั้งค่า) ไม่ขึ้นเป็นบรรทัดในบิล
            // ทุกรายการคิดเต็มจำนวนต่อห้อง (= วิธี PER_ROOM) — ดู docs/feature/launch/phase1-sales-launch.md § 7
            if (expense.amount === 0) continue;
            items.push({
                name: expense.name,
                amount: expense.amount,
                category: 'COMMON_EXPENSE',
                sourceId: expense.id,
                isActive: true,
                reason: REASON_INITIAL,
            });
        }

        for (const adjustment of room.adjustments) {
            const amount = adjustment.type === 'DISCOUNT' ? -adjustment.amount : adjustment.amount;
            items.push({
                name: adjustment.name,
                amount,
                category: 'ADJUSTMENT',
                sourceId: adjustment.id,
                isActive: true,
                reason: REASON_INITIAL,
            });
        }

        for (const charge of room.specialCharges) {
            items.push({
                name: charge.description,
                amount: charge.amount,
                category: 'SPECIAL_CHARGE',
                sourceId: charge.id,
                deferredSourceId: charge.deferredSourceId,
                isActive: true,
                reason: REASON_INITIAL,
            });
        }

        // final rounding เป็นจำนวนเต็มเกิดขึ้นครั้งเดียวตรงนี้ (grandTotal) เท่านั้น — ปัดลงเสมอ ยอดชำระไม่เกินผลรวมรายการ
        // item ย่อยแต่ละบรรทัดยังคงค่า precision เดิมของตัวเอง (ดู docs/fix/billing/floor-invoice-total.md)
        const grandTotal = floorBaht(items.reduce((sum, item) => sum + item.amount, 0));

        return {roomId: room.roomId, grandTotal, items};
    }
}
