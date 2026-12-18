import {RoomBatchNameExistError} from "@/server/rooms/domain/errors/rooms.error";

export interface RoomBatchGenerateFloor {
    floorNumber: number;
    roomCount: number;
    // เลขที่ต้องข้ามเฉพาะชั้นนี้ (รวมกับ command.excludedLocalSeqNumbers) — optional เพื่อให้ caller เดิมไม่ต้องส่ง
    excludedLocalSeqNumbers?: number[];
}

export interface RoomBatchGenerateBuilding {
    name: string;
    floors: RoomBatchGenerateFloor[];
}

export interface RoomBatchGenerateCommand {
    includeBuildingName: boolean;
    includeFloorNumber: boolean;
    excludedLocalSeqNumbers: number[];
    buildings: RoomBatchGenerateBuilding[];
}

export interface GeneratedRoomName {
    name: string;
    buildingName: string;
    floorNumber: number;
}

export class RoomBatchGenerateService {
    generate(command: RoomBatchGenerateCommand): GeneratedRoomName[] {
        const generated: GeneratedRoomName[] = [];
        const seenNames = new Set<string>();

        for (const building of command.buildings) {
            for (const floor of building.floors) {
                // ยกเว้นระดับ command ใช้กับทุกชั้น + ยกเว้นเฉพาะชั้นนี้ — สร้าง set ต่อชั้นเพื่อไม่ให้รั่วไปชั้น/อาคารอื่น
                const excluded = new Set([...command.excludedLocalSeqNumbers, ...(floor.excludedLocalSeqNumbers ?? [])]);
                // เดินหน้า localSeq ต่อไปเรื่อยๆ ข้ามเลขที่ถูก exclude จนกว่าจะได้ห้องครบตามจำนวนที่ขอจริง
                // (roomCount) — ชดเชยเลขที่ถูกข้ามด้วยการขยายช่วงต่อ ไม่ตัดจำนวนห้องทั้งชั้นให้ขาดไป
                let localSeq = 0;
                let generatedOnFloor = 0;
                while (generatedOnFloor < floor.roomCount) {
                    localSeq++;
                    if (excluded.has(localSeq)) continue;
                    generatedOnFloor++;

                    const name = [
                        command.includeBuildingName ? building.name : "",
                        command.includeFloorNumber ? String(floor.floorNumber) : "",
                        String(localSeq).padStart(2, "0"),
                    ].join("");

                    if (seenNames.has(name)) {
                        throw new RoomBatchNameExistError([name]);
                    }
                    seenNames.add(name);

                    generated.push({name, buildingName: building.name, floorNumber: floor.floorNumber});
                }
            }
        }

        return generated;
    }
}
