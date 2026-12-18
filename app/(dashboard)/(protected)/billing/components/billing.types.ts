import {ItemCategory} from "@/server/billing/domain/entities/invoiceItem.entity";
import {Home, Droplets, Layers, Receipt, Tag, AlertTriangle, Zap} from "lucide-react";
import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from "@/server/billing/applications/dto/billingCycle.dto";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";

export interface RoomBillingData {
    id: string;
    roomNumber: string;
    baseRent: number;
    waterUsage: number | null;
    electricUsage: number | null;
    activeSubscriptionCount: number;
    invoiceTotalAmount: number | null;
    invoiceStatus: 'DRAFT' | 'PUBLISHED' | 'PAID' | null;
    // มีบิลในรอบแต่ห้องว่าง/ถูกลบแล้ว (AL-33) — ไม่มี = ห้องมีผู้เช่า
    roomState?: 'VACANT' | 'DELETED';
}

export type CycleStatus = 'DRAFT' | 'PUBLISHED' | 'PAID' | null;

export interface EditInvoiceMeterItem {
    invoiceItemId: string;
    type: 'WATER' | 'ELECTRIC';
    label: string;
    prevReading: number;
    currReading: number;
    amount: number;
    // false = เลขครั้งก่อนมาจากเลขของเดือนก่อน แก้ที่บิลนี้ไม่ได้ (docs/fix/meter/meter-reading-correction.md Rule D) — ไม่ระบุ = แก้ได้
    isFirstReading?: boolean;
}

export interface EditInvoiceAdjustmentItem {
    invoiceItemId: string;
    name: string;
    amount: number; // absolute value — type ด้านล่างเป็นตัวกำหนดเครื่องหมาย
    type: 'DISCOUNT' | 'SURCHARGE';
}

export interface EditInvoiceSpecialChargeItem {
    invoiceItemId: string;
    description: string;
    amount: number;
}

export interface EditInvoiceSubscriptionItem {
    invoiceItemId: string;
    name: string;
    amount: number;
}

export interface EditInvoiceData {
    roomId: string;
    roomNumber: string;
    invoiceId: string;
    baseRent: number;
    meterItems: EditInvoiceMeterItem[];
    adjustmentItems: EditInvoiceAdjustmentItem[];
    specialChargeItems: EditInvoiceSpecialChargeItem[];
    subscriptionItems: EditInvoiceSubscriptionItem[];
}

export const cycleStatusStyle: Record<string, { bg: string; text: string }> = {
    NONE: {bg: '#e5e7eb', text: '#374151'},
    DRAFT: {bg: '#fef3c7', text: '#92400e'},
    PUBLISHED: {bg: '#dbeafe', text: '#1e40af'},
    PAID: {bg: '#ecfdf5', text: '#119d60'},
};

export function getCycleStyle(status: CycleStatus) {
    return cycleStatusStyle[status ?? 'NONE'];
}

export const monthOptions = [
    {value: 1,  label: "มกราคม",   shortLabel: "ม.ค."},
    {value: 2,  label: "กุมภาพันธ์", shortLabel: "ก.พ."},
    {value: 3,  label: "มีนาคม",   shortLabel: "มี.ค."},
    {value: 4,  label: "เมษายน",   shortLabel: "เม.ย."},
    {value: 5,  label: "พฤษภาคม",  shortLabel: "พ.ค."},
    {value: 6,  label: "มิถุนายน",  shortLabel: "มิ.ย."},
    {value: 7,  label: "กรกฎาคม",  shortLabel: "ก.ค."},
    {value: 8,  label: "สิงหาคม",  shortLabel: "ส.ค."},
    {value: 9,  label: "กันยายน",  shortLabel: "ก.ย."},
    {value: 10, label: "ตุลาคม",   shortLabel: "ต.ค."},
    {value: 11, label: "พฤศจิกายน", shortLabel: "พ.ย."},
    {value: 12, label: "ธันวาคม",  shortLabel: "ธ.ค."},
];

// label ของ 4 ประเภทรายการบิล (COMMON_EXPENSE/SPECIAL_CHARGE/ADJUSTMENT/SUBSCRIPTION) ต้องใช้คำเดียวกันนี้เป๊ะๆ
// ทุกที่ในระบบ (sidebar, หน้า /settings/*, dialog แก้ไขบิล, รายงาน) — description คือนิยามธุรกิจของแต่ละประเภท
// ใช้แสดงเป็น tooltip/คำอธิบายประกอบ ห้ามเขียนคำอธิบายเองใหม่ที่จุดอื่น ให้ import มาจากตรงนี้เสมอ
export const categoryMeta: Record<ItemCategory, { label: string; icon: typeof Home; color: string; description?: string }> = {
    BASE_RENT: {label: "ค่าเช่าห้อง", icon: Home, color: "#64748b"},
    UTILITY: {label: "ค่าน้ำ/ไฟ", icon: Droplets, color: "#3b82f6"},
    SUBSCRIPTION: {
        label: "ค่าบริการเสริมรายเดือน",
        icon: Layers,
        color: "#8b5cf6",
        description: "บริการหรือรายการเสริมที่เรียกเก็บทุกรอบบิลต่อเนื่อง จนกว่าห้องจะยกเลิกอย่างชัดเจน " +
            "เช่น ค่าเช่าเราเตอร์ Wi-Fi เสริม 150 บาท/เดือน (เรียกเก็บทุกเดือนจนกว่าจะคืนอุปกรณ์)",
    },
    COMMON_EXPENSE: {
        label: "ค่าใช้จ่ายส่วนกลาง",
        icon: Receipt,
        color: "#14b8a6",
        description: "ค่าใช้จ่ายคงที่ที่เรียกเก็บทุกเดือนโดยไม่มีข้อยกเว้น เช่น ค่าบำรุงรักษาส่วนกลาง 500 บาท/เดือน",
    },
    ADJUSTMENT: {
        label: "ส่วนลด/ส่วนเพิ่ม",
        icon: Tag,
        color: "#f59e0b",
        description: "รายการปรับยอดแบบมีวันเริ่มต้น-สิ้นสุดที่กำหนดไว้ และหมดอายุอัตโนมัติเมื่อครบกำหนด " +
            "เช่น ส่วนลดโปรโมชั่นค่าห้อง 500 บาท (มีผล 1–31 ม.ค.)",
    },
    SPECIAL_CHARGE: {
        label: "ค่าใช้จ่ายพิเศษ",
        icon: AlertTriangle,
        color: "#ef4444",
        description: "ค่าใช้จ่ายเบ็ดเตล็ดที่เรียกเก็บเฉพาะรอบบิลใดรอบบิลหนึ่งเท่านั้น " +
            "เช่น ค่าซ่อมลูกบิดประตู 300 บาท (เรียกเก็บเฉพาะเดือนนี้เดือนเดียว)",
    },
};

// เฉพาะ payment method ที่ยัง active และเรียงตาม sortOrder — ใช้ตอน derive initial state ของหน้า /billing
// จาก props ที่ Server Component ส่งมา (ย้ายมาจาก fetchStatic เดิม, กติกาเดิมไม่เปลี่ยน)
export function sortActivePaymentMethods(methods: IResponsePaymentMethod[]): IResponsePaymentMethod[] {
    return methods.filter((pm) => pm.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
}

export const INITIAL_CYCLE_MONTH = 1;
export const INITIAL_CYCLE_YEAR = 2000;
export const MAX_ROOMS_PER_GENERATION = 100;

export function formatCurrency(value: number) {
    return value.toLocaleString("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

export function formatReading(value: number) {
    const [integerPart, decimalPart] = String(value).split(".");
    const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return decimalPart ? `${formattedInteger}.${decimalPart}` : formattedInteger;
}

// UTILITY InvoiceItem.name ถูก set เป็นค่าคงที่ 2 ค่านี้เสมอโดย BillingCalculationService (ค่าเดิมไม่เปลี่ยนแม้ผ่าน
// revise) ใช้แยกน้ำ/ไฟตรงนี้แทนการเทียบ sourceId กับ MeterRecord
export const UTILITY_WATER_LABEL = 'ค่าน้ำประปา';
export const UTILITY_ELECTRIC_LABEL = 'ค่าไฟฟ้า';

export type CycleBreakdownStatus = 'DRAFT' | 'PUBLISHED' | 'PAID';

// ป้ายสถานะบิลภาษาไทย — ใช้ทุกที่ที่โชว์สถานะ (dialog สรุปรอบ, การ์ดรอบบิล, รายงาน) ห้ามโชว์ค่า enum ตรงๆ
export const INVOICE_STATUS_LABEL: Record<CycleBreakdownStatus, string> = {
    DRAFT: 'ร่าง',
    PUBLISHED: 'ส่งบิลแล้ว',
    PAID: 'ชำระแล้ว',
};

// ไอคอนต่อรายการ: ค่าไฟฟ้าใช้สายฟ้า ไม่ใช่หยดน้ำของหมวด UTILITY
export function getItemIcon(item: { category: ItemCategory; name: string }): typeof Home {
    if (item.category === 'UTILITY' && item.name === UTILITY_ELECTRIC_LABEL) return Zap;
    return categoryMeta[item.category].icon;
}

export interface CycleBreakdown {
    categoryTotals: Map<string, number>;
    statusBreakdown: Record<CycleBreakdownStatus, { count: number; amount: number }>;
    grandTotal: number;
    roomStats: { total: number; invoiced: number; notInvoiced: number; meterReady: number };
    invoicedRooms: IResponseInvoiceDetail[];
}

// คำนวณ breakdown ของรอบบิลหนึ่งเดือนจาก cyclePeriod ที่ fetch มาแล้ว (ไม่มี dependency, pure function) — ใช้ร่วมกัน
// โดย CycleSummaryDialog (modal สรุปย่อ) และหน้า /billing/report (รายงานเต็ม) เพื่อไม่ให้คำนวณซ้ำสองที่
export function computeCycleBreakdown(cyclePeriod: IResponseBillingCyclePeriod | null): CycleBreakdown {
    // เฉพาะห้องที่ออกบิลแล้ว (inv.id truthy) เท่านั้นที่มี invoiceItems ให้รวม
    const invoicedRooms = (cyclePeriod?.invoice ?? []).filter((inv) => !!inv.id);

    const categoryTotals = new Map<string, number>();
    const addCategory = (key: string, amount: number) => categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + amount);
    invoicedRooms.forEach((inv) => {
        inv.invoiceItems
            .filter((item) => item.isActive !== false) // กันแถวเก่าที่ถูก revise ทับไปแล้ว
            .forEach((item) => {
                if (item.category !== 'UTILITY') {
                    addCategory(item.category, item.amount);
                    return;
                }
                if (item.name === UTILITY_WATER_LABEL) addCategory('UTILITY_WATER', item.amount);
                else if (item.name === UTILITY_ELECTRIC_LABEL) addCategory('UTILITY_ELECTRIC', item.amount);
                else addCategory('UTILITY_OTHER', item.amount); // กันเหนียว เผื่อ name ไม่ตรงรูปแบบที่คาด
            });
    });

    const statusBreakdown: Record<CycleBreakdownStatus, { count: number; amount: number }> = {
        DRAFT: {count: 0, amount: 0},
        PUBLISHED: {count: 0, amount: 0},
        PAID: {count: 0, amount: 0},
    };
    invoicedRooms.forEach((inv) => {
        if (!inv.status) return;
        statusBreakdown[inv.status].count += 1;
        statusBreakdown[inv.status].amount += inv.grandTotal;
    });

    const grandTotal = invoicedRooms.reduce((sum, inv) => sum + inv.grandTotal, 0);

    const roomStats = {
        total: cyclePeriod?.invoice.length ?? 0,
        invoiced: invoicedRooms.length,
        notInvoiced: (cyclePeriod?.invoice.length ?? 0) - invoicedRooms.length,
        meterReady: (cyclePeriod?.invoice ?? []).filter(
            (inv) => inv.meter.some((m) => m.type === 'WATER') && inv.meter.some((m) => m.type === 'ELECTRIC'),
        ).length,
    };

    return {categoryTotals, statusBreakdown, grandTotal, roomStats, invoicedRooms};
}

// endDate ที่ backend ส่งมาเป็น exclusive boundary — ลบ 1 วัน
// (เป็น UTC millis ตรงๆ ไม่ใช้ date-fns) เพื่อแสดงวันสุดท้ายที่รวมอยู่ในรอบบิลจริง โดยไม่ขึ้นกับ timezone ของผู้ดู
export function formatBillingPeriod(startDate: Date | string, endDate: Date | string): string {
    const start = new Date(startDate);
    const inclusiveEnd = new Date(new Date(endDate).getTime() - 24 * 60 * 60 * 1000);
    const fmt = (d: Date) => {
        const day = d.getUTCDate();
        const month = monthOptions.find((m) => m.value === d.getUTCMonth() + 1)?.shortLabel ?? "";
        const year = d.getUTCFullYear();
        return `${day} ${month} ${year}`;
    };
    return `${fmt(start)} – ${fmt(inclusiveEnd)}`;
}

// แชร์/พิมพ์/export ได้เฉพาะบิลที่เผยแพร่แล้ว (PAID ผ่านการเผยแพร่มาก่อนเสมอ) — บิลร่างดูตัวอย่างได้อย่างเดียว
// ดู docs/fix/billing/rate-change-flow.md Rule F
export function isSharableInvoiceStatus(status: string | null | undefined): boolean {
    return status === 'PUBLISHED' || status === 'PAID';
}
