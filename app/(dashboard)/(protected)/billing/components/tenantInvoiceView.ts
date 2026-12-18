import {IResponseBillingCyclePeriod, IResponseInvoiceDetail, IResponseInvoiceItem} from "@/server/billing/applications/dto/billingCycle.dto";
import {roundMoney} from "@/server/share/libs/money";
import {monthOptions} from "./billing.types";

// ใบแจ้งหนี้ของผู้เช่า (พิมพ์ A5 × 2 ต่อ A4 + รูปแชร์) — view model เป็น pure function เพื่อ test กติกาได้โดยไม่ render
// ดู docs/feature/billing/tenant-print-invoice.md

export interface TenantInvoiceMeterRow {
    type: 'WATER' | 'ELECTRIC';
    previous: number;
    current: number;
    units: number;
    unitPrice: number;
    amount: number;
}

export interface TenantInvoiceView {
    invoiceId: string;
    invoiceNumber: string;
    issueDate: string | null;
    roomName: string;
    billingMonth: string;
    dueDate: string | null;
    meterRows: TenantInvoiceMeterRow[];
    items: IResponseInvoiceItem[];
    // grandTotal − Σ รายการ active — billing ปัดยอดรวมลงเป็นบาทครั้งเดียว จึงเป็น 0 หรือติดลบ (docs/fix/billing/floor-invoice-total.md)
    // แสดงเป็นบรรทัดของตัวเองให้ทุกบรรทัดรวมกันได้ยอดที่ต้องชำระพอดี
    rounding: number;
    payable: number;
    isPaid: boolean;
    paidAt: string | null;
}

type CycleInfo = Pick<IResponseBillingCyclePeriod, 'cycleMonth' | 'cycleYear' | 'dueDate'>;

const BANGKOK = 'Asia/Bangkok';

// th-TH ใช้ปฏิทินพุทธ (พ.ศ.) เป็นค่าตั้งต้น — ทุกวันที่ที่ผู้เช่าเห็นเป็น พ.ศ. (D5)
export function formatThaiDate(value: Date | string): string {
    return new Date(value).toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: 'numeric', timeZone: BANGKOK});
}

export function formatThaiMonthYear(cycleMonth: number, cycleYear: number): string {
    return `${monthOptions.find((m) => m.value === cycleMonth)?.label ?? cycleMonth} ${cycleYear + 543}`;
}

// คำนวณจากรอบ + ห้อง ไม่เก็บใน DB: 1 รอบต่อเดือน (BR-60) + ชื่อห้องไม่ซ้ำใน workspace = ไม่ซ้ำ พิมพ์ซ้ำได้เลขเดิม (D1)
// ปี พ.ศ. ให้ตรงกับวันที่บนใบ — เลขนี้สร้างตอนแสดงผลเท่านั้น ไม่ได้เก็บใน DB (docs/fix/billing/invoice-image-print-polish.md ข้อ 5)
export function invoiceNumber(cycleYear: number, cycleMonth: number, roomName: string): string {
    return `INV-${cycleYear + 543}${String(cycleMonth).padStart(2, '0')}-${roomName}`;
}

// พิมพ์ทั้งรอบ: ค่าตั้งต้นเฉพาะบิลที่เผยแพร่แล้วและยังไม่ชำระ, ติ๊ก "รวมที่ชำระแล้ว" เพิ่มบิลที่ชำระแล้ว — บิลร่างไม่พิมพ์เด็ดขาด (D6)
export function selectInvoicesToPrint(
    cyclePeriod: IResponseBillingCyclePeriod | null,
    {includePaid}: { includePaid: boolean },
): IResponseInvoiceDetail[] {
    return (cyclePeriod?.invoice ?? [])
        .filter((invoice) => !!invoice.id && (invoice.status === 'PUBLISHED' || (includePaid && invoice.status === 'PAID')))
        .sort((a, b) => a.roomName.localeCompare(b.roomName, 'th', {numeric: true}));
}

export function buildTenantInvoice(invoice: IResponseInvoiceDetail, cycle: CycleInfo): TenantInvoiceView {
    const items = invoice.invoiceItems.filter((item) => item.isActive);
    const itemsTotal = roundMoney(items.reduce((sum, item) => sum + item.amount, 0), 2);
    const cycleMonth = cycle.cycleMonth ?? 1;
    const cycleYear = cycle.cycleYear ?? new Date().getFullYear();

    // แถวมิเตอร์ = เลขที่รายการค่าน้ำ/ไฟของบิลอ้างจริง (sourceId) — ไม่ใช่เลขอื่นของห้องในเดือนเดียวกัน
    const meterRows = items
        .filter((item) => item.category === 'UTILITY')
        .map((item) => invoice.meter.find((reading) => reading.id && reading.id === item.sourceId))
        .filter((reading) => reading !== undefined)
        .map((reading) => ({
            type: reading.type,
            previous: reading.previousMeter,
            current: reading.currentMeter,
            units: roundMoney(reading.currentMeter - reading.previousMeter, 2),
            unitPrice: reading.unitPrice,
            amount: reading.totalAmount,
        }));

    const isPaid = invoice.status === 'PAID';
    return {
        invoiceId: invoice.id ?? invoice.roomId,
        invoiceNumber: invoiceNumber(cycleYear, cycleMonth, invoice.roomName),
        issueDate: invoice.createdAt ? formatThaiDate(invoice.createdAt) : null,
        roomName: invoice.roomName,
        billingMonth: formatThaiMonthYear(cycleMonth, cycleYear),
        dueDate: cycle.dueDate ? formatThaiDate(cycle.dueDate) : null,
        meterRows,
        items,
        rounding: roundMoney(invoice.grandTotal - itemsTotal, 2),
        payable: invoice.grandTotal,
        isPaid,
        paidAt: isPaid && invoice.slip ? formatThaiDate(invoice.slip.paymentDate) : null,
    };
}
