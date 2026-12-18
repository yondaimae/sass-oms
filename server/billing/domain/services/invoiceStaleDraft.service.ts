import {roundMoney} from "@/server/share/libs/money";
import {ItemCategory} from "@/server/billing/domain/entities/invoiceItem.entity";
import {ComputedInvoiceData} from "@/server/billing/domain/services/billingCalculation.service";

export interface DraftInvoiceSnapshot {
    id: string;
    roomId: string;
    grandTotal: number;
    items: { name: string; category: ItemCategory; sourceId?: string | null; amount: number; isActive?: boolean }[];
}

const itemKey = (item: { category: ItemCategory; sourceId?: string | null; amount: number }) =>
    `${item.category}|${item.sourceId ?? ''}|${roundMoney(item.amount, 2)}`;

// บิลร่างเก็บยอดเป็น snapshot — "เก่า" = คำนวณใหม่จากข้อมูลวันนี้แล้วไม่ตรงกับที่บิลเก็บไว้ (docs/fix/billing/rate-change-flow.md Rule E/H)
// pure function: ผู้เรียกคำนวณใหม่ด้วย BillingCalculationService แล้วส่งผลของห้องนั้นเข้ามา — ไม่มีข้อยกเว้น: บิลร่างต้องเท่ากับการคำนวณใหม่
// จากต้นทางเสมอ (Edit Invoice ใช้กับบิลร่างไม่ได้ — docs/fix/billing/draft-removals-and-charge-month.md Rule A1)
export class InvoiceStaleDraftFinder {
    public isStale(draft: DraftInvoiceSnapshot, expected: ComputedInvoiceData): boolean {
        if (roundMoney(draft.grandTotal, 2) !== roundMoney(expected.grandTotal, 2)) return true;
        const current = draft.items.filter((i) => i.isActive !== false).map(itemKey).sort();
        const fresh = expected.items.map(itemKey).sort();
        return current.length !== fresh.length || current.some((key, index) => key !== fresh[index]);
    }
}
