import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {GeneratedRoomName, RoomBatchGenerateService} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {roomBatchCreateBuildingSchema, roomBatchCreateFloorSchema} from "@/server/rooms/applications/dto/room.dto";

export const generateService = new RoomBatchGenerateService();

export type RoomBatchStep = 1 | 2 | 3 | 4;

export const ROOM_BATCH_STEPS: { step: RoomBatchStep; label: string }[] = [
    {step: 1, label: "สร้างห้อง"},
    {step: 2, label: "ตั้งสถานะ"},
    {step: 3, label: "ตั้งราคา"},
    {step: 4, label: "สรุป"},
];

// สีของชิปห้องพักไล่ตามอาคาร (ไม่ใช่ชั้น) เพื่อให้แยกห้องต่างอาคารออกจากกันได้ง่ายด้วยตา — ชั้นไม่มีผลต่อสี
// (ห้องชั้น 1 กับชั้น 2 ของอาคารเดียวกันใช้สีเดียวกัน) วนลูปสีถ้าจำนวนอาคารเกิน palette
export const BUILDING_DOT_COLOR_CLASSES = [
    "bg-blue-500",
    "bg-emerald-500",
    "bg-amber-500",
    "bg-fuchsia-500",
    "bg-cyan-500",
    "bg-rose-500",
];

// สีขอบซ้ายของกล่อง accordion ต่ออาคาร — ใช้ index เดียวกับ BUILDING_DOT_COLOR_CLASSES เพื่อให้ผู้ใช้จับคู่
// "อาคารนี้อยู่ตรงไหนในส่วนราคา" ได้ด้วยสีเดียวกันทั้งสองจุด
export const BUILDING_ACCENT_BORDER_CLASSES = [
    "border-l-blue-500",
    "border-l-emerald-500",
    "border-l-amber-500",
    "border-l-fuchsia-500",
    "border-l-cyan-500",
    "border-l-rose-500",
];

export const buildingNameForIndex = (index: number) => String.fromCharCode(65 + index);

export const makeFloors = (count: number) =>
    Array.from({length: count}, (_, i) => ({floorNumber: i + 1, roomCount: 10, excludedRaw: ""}));

export const makeBuildings = (count: number) =>
    Array.from({length: count}, (_, i) => ({name: buildingNameForIndex(i), floors: makeFloors(1)}));

export const parseNumberList = (raw: string): number[] =>
    raw.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isFinite(n) && n > 0);

// เก็บเลขที่ยกเว้นต่อชั้นเป็น string ดิบ (excludedRaw) ผูกกับ <Input> ตรงๆ เหมือน baseRent — แปลงเป็น
// excludedLocalSeqNumbers: number[] ตอน resolveExclusions เท่านั้น (ทั้ง preview และ submit ใช้ตัวเดียวกัน)
const floorFormSchema = roomBatchCreateFloorSchema
    .omit({excludedLocalSeqNumbers: true})
    .extend({excludedRaw: z.string()});

const buildingFormSchema = roomBatchCreateBuildingSchema.extend({
    floors: z.array(floorFormSchema).min(1),
});

// เก็บ baseRent เป็น string ตลอด (ไม่ใช้ z.coerce.number() แบบฝั่ง backend) เพื่อให้ผูกกับ <Input> ผ่าน
// form.register() ตรงๆ ได้โดยไม่ต้องยุ่งกับ type ของ output schema ที่ถูก coerce แล้ว — แปลงเป็น number
// ตอน map เป็น RoomBatchCreateCommand ก่อนส่งเท่านั้น
const priceTierFormSchema = z.object({
    baseRent: z.string()
        .min(1, MessageKeyMap.validate.required)
        .refine((v) => Number(v) > 0, MessageKeyMap.validate.amountIsPositive),
    roomNumbers: z.array(z.string()),
});

export const roomBatchFormSchema = z.object({
    excludedRaw: z.string(),
    includeBuildingName: z.boolean(),
    includeFloorNumber: z.boolean(),
    // true = ใช้ช่อง excludedRaw ช่องเดียวกับทุกชั้นของทุกอาคาร, false = ใช้ excludedRaw ต่อชั้นแทน (โหมดใดโหมดหนึ่ง)
    applyExclusionToAllBuildings: z.boolean(),
    buildings: z.array(buildingFormSchema).min(1),
    priceTiers: z.array(priceTierFormSchema).min(1),
    // รายชื่อห้องที่ต้องตั้ง status = OCCUPIED — ห้องที่ไม่ถูกระบุในนี้ทั้งหมดเป็น VACANT (ค่า default)
    occupiedRoomNumbers: z.array(z.string()),
});

export type RoomBatchFormValues = z.infer<typeof roomBatchFormSchema>;

// แปลงค่าฟอร์มเป็นเลขที่ยกเว้นตามโหมดที่ active เท่านั้น — ค่าที่พิมพ์ค้างไว้ของอีกโหมดจะไม่ถูกส่ง/ไม่ถูกคำนวณ
// (กันค่าเก่าค้างแล้วทำให้ห้องหายเงียบๆ) ใช้ร่วมกันทั้ง preview และ submit เพื่อไม่ให้สองที่ต่างกัน
export const resolveExclusions = (
    values: Pick<RoomBatchFormValues, "applyExclusionToAllBuildings" | "excludedRaw" | "buildings">,
) => {
    const applyToAll = values.applyExclusionToAllBuildings;
    return {
        excludedLocalSeqNumbers: applyToAll ? parseNumberList(values.excludedRaw) : [],
        buildings: values.buildings.map((building) => ({
            name: building.name,
            floors: building.floors.map((floor) => ({
                floorNumber: floor.floorNumber,
                roomCount: floor.roomCount,
                excludedLocalSeqNumbers: applyToAll ? [] : parseNumberList(floor.excludedRaw),
            })),
        })),
    };
};

export interface RoomFloorGroup {
    buildingName: string;
    floorNumber: number;
    rooms: GeneratedRoomName[];
}

// จัดกลุ่มห้องตามอาคาร+ชั้น คงลำดับที่ generate (อาคาร → ชั้น → เลขห้อง) — ใช้แสดงห้องแยกบรรทัดต่อชั้นใน step 2/3
export const groupRoomsByFloor = (rooms: GeneratedRoomName[]): RoomFloorGroup[] => {
    const groups = new Map<string, RoomFloorGroup>();
    for (const room of rooms) {
        const key = `${room.buildingName}\u0000${room.floorNumber}`;
        const existing = groups.get(key);
        if (existing) {
            existing.rooms.push(room);
        } else {
            groups.set(key, {buildingName: room.buildingName, floorNumber: room.floorNumber, rooms: [room]});
        }
    }
    return [...groups.values()];
};

// ตัดชื่อห้องที่ไม่ได้ generate อยู่แล้วออกจากราคา/สถานะ (เกิดเมื่อ user ย้อนกลับไปแก้อาคาร/ชั้นหลังเลือกราคา
// หรือสถานะไปแล้ว) — คงทุกเรทราคาไว้พร้อมอัตราเดิมแม้ห้องในเรทจะโดนตัดหมด
export const pruneSelections = (
    values: Pick<RoomBatchFormValues, "priceTiers" | "occupiedRoomNumbers">,
    generatedNames: Set<string>,
) => {
    let changed = false;
    const priceTiers = values.priceTiers.map((tier) => {
        const roomNumbers = tier.roomNumbers.filter((name) => generatedNames.has(name));
        if (roomNumbers.length !== tier.roomNumbers.length) changed = true;
        return {...tier, roomNumbers};
    });
    const occupiedRoomNumbers = values.occupiedRoomNumbers.filter((name) => generatedNames.has(name));
    if (occupiedRoomNumbers.length !== values.occupiedRoomNumbers.length) changed = true;
    return {priceTiers, occupiedRoomNumbers, changed};
};

// ห้องที่ยังไม่ถูกจัดเข้าเรทราคา หรือถูกจัดเข้ามากกว่า 1 เรท — backend บังคับให้ทุกห้องอยู่เรทเดียวพอดี
// (RoomBatchUnassignedError) จึงใช้เป็น gate ก่อนเข้า step สรุป
export const findUnpricedRooms = (
    priceTiers: RoomBatchFormValues["priceTiers"],
    generatedNames: string[],
): string[] => {
    const assignedCount = new Map<string, number>();
    for (const tier of priceTiers) {
        for (const name of tier.roomNumbers) {
            assignedCount.set(name, (assignedCount.get(name) ?? 0) + 1);
        }
    }
    return generatedNames.filter((name) => (assignedCount.get(name) ?? 0) !== 1);
};
