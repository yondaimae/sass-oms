import {z} from "zod";
import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";

export const meterConfigSchema = z.object({
    // ฟอร์มถือค่าเป็น number เสมอ — ระบุ input ของ coerce เป็น number ให้ type ของฟอร์มตรงกับ output (zod 4: input ตั้งต้นเป็น unknown)
    cycleMonth: z.coerce.number<number>().int().min(1).max(12),
    cycleYear: z.coerce.number<number>().int().min(2000),
    typeFilter: z.enum(["all", "WATER", "ELECTRIC"]),
    waterUnitPrice: z.string(),
    electricUnitPrice: z.string(),
});

export type MeterConfigValues = z.infer<typeof meterConfigSchema>;

export type MeterTypeFilter = "all" | MeterRecordCommand["type"];

export type MeterFieldName = "currentWater" | "currentElectric" | "prevWaterInput" | "prevElectricInput";

export interface RoomMeterData {
    id: string;
    roomNumber: string;
    prevWater: number;
    prevElectric: number;
    prevWaterInput: string;
    prevElectricInput: string;
    isPrevWaterEditable: boolean;
    isPrevElectricEditable: boolean;
    currentWater: string;
    currentElectric: string;
    waterRecordId?: string;
    electricRecordId?: string;
}

export const monthOptions = [
    {value: 1, label: "มกราคม", shortLabel: "ม.ค."},
    {value: 2, label: "กุมภาพันธ์", shortLabel: "ก.พ."},
    {value: 3, label: "มีนาคม", shortLabel: "มี.ค."},
    {value: 4, label: "เมษายน", shortLabel: "เม.ย."},
    {value: 5, label: "พฤษภาคม", shortLabel: "พ.ค."},
    {value: 6, label: "มิถุนายน", shortLabel: "มิ.ย."},
    {value: 7, label: "กรกฎาคม", shortLabel: "ก.ค."},
    {value: 8, label: "สิงหาคม", shortLabel: "ส.ค."},
    {value: 9, label: "กันยายน", shortLabel: "ก.ย."},
    {value: 10, label: "ตุลาคม", shortLabel: "ต.ค."},
    {value: 11, label: "พฤศจิกายน", shortLabel: "พ.ย."},
    {value: 12, label: "ธันวาคม", shortLabel: "ธ.ค."},
];

const meterCycleSearchSchema = meterConfigSchema.pick({cycleMonth: true, cycleYear: true});

// เดือนที่เลือกของหน้าจดมิเตอร์มาจาก URL (?month=&year=) — ไม่มี/ผิดรูปแบบคืน null ให้ page.tsx เลือกเดือนเริ่มต้นด้วย loadDefaultCycle
// (เวลาไทย + วันตัดรอบ) ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
export function resolveMeterCycle(
    searchParams: Record<string, string | string[] | undefined>,
): { cycleMonth: number; cycleYear: number } | null {
    const parsed = meterCycleSearchSchema.safeParse({cycleMonth: searchParams.month, cycleYear: searchParams.year});
    if (parsed.success && typeof searchParams.month === "string" && typeof searchParams.year === "string") {
        return parsed.data;
    }
    return null;
}

export function getCycleKey(month: number, year: number) {
    return year * 100 + month;
}

export function getLatestPreviousRecord(
    records: MeterRecordCommand[],
    roomId: string,
    type: MeterRecordCommand["type"],
    cycleMonth: number,
    cycleYear: number,
) {
    const currentKey = getCycleKey(cycleMonth, cycleYear);
    // แถวที่ถูกแทนที่ (isActive = false) ไม่ใช่เลขของเดือนนั้นแล้ว
    return records
        .filter((record) => {
            return record.isActive !== false
                && record.roomId === roomId
                && record.type === type
                && getCycleKey(record.cycleMonth, record.cycleYear) < currentKey;
        })
        .sort((a, b) => getCycleKey(b.cycleMonth, b.cycleYear) - getCycleKey(a.cycleMonth, a.cycleYear))[0];
}

export function getCurrentRecord(
    records: MeterRecordCommand[],
    roomId: string,
    type: MeterRecordCommand["type"],
    cycleMonth: number,
    cycleYear: number,
) {
    return records.find((record) => {
        return record.isActive !== false
            && record.roomId === roomId
            && record.type === type
            && record.cycleMonth === cycleMonth
            && record.cycleYear === cycleYear;
    });
}

export function normalizeDecimalInput(value: string) {
    return value === "" || /^\d*(\.\d{0,2})?$/.test(value);
}

export function calculateTotal(prevReading: number, currReading: number, unitPrice: number) {
    return Math.round(Math.max(currReading - prevReading, 0) * unitPrice * 100) / 100;
}

export function formatReading(value: number) {
    const [integerPart, decimalPart] = String(value).split(".");
    const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return decimalPart ? `${formattedInteger}.${decimalPart}` : formattedInteger;
}

export function buildMeterRecordCommands(rooms: RoomMeterData[], config: MeterConfigValues): MeterRecordCommand[] {
    const showWater = config.typeFilter === "all" || config.typeFilter === "WATER";
    const showElectric = config.typeFilter === "all" || config.typeFilter === "ELECTRIC";
    const waterUnitPrice = Number(config.waterUnitPrice);
    const electricUnitPrice = Number(config.electricUnitPrice);

    return rooms.flatMap((room) => {
        const items: MeterRecordCommand[] = [];

        if (showWater && room.currentWater !== "") {
            const currReading = Number(room.currentWater);
            const prevReading = room.isPrevWaterEditable ? Number(room.prevWaterInput) : room.prevWater;
            items.push({
                roomId: room.id,
                type: "WATER",
                prevReading,
                currReading,
                unitPrice: waterUnitPrice,
                totalAmount: calculateTotal(prevReading, currReading, waterUnitPrice),
                cycleMonth: config.cycleMonth,
                cycleYear: config.cycleYear,
                isActive: false,
            });
        }

        if (showElectric && room.currentElectric !== "") {
            const currReading = Number(room.currentElectric);
            const prevReading = room.isPrevElectricEditable ? Number(room.prevElectricInput) : room.prevElectric;
            items.push({
                roomId: room.id,
                type: "ELECTRIC",
                prevReading,
                currReading,
                unitPrice: electricUnitPrice,
                totalAmount: calculateTotal(prevReading, currReading, electricUnitPrice),
                cycleMonth: config.cycleMonth,
                cycleYear: config.cycleYear,
                isActive: false,
            });
        }

        return items;
    });
}
