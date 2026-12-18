import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {ITenantLimitRepository} from "@/server/rooms/domain/contracts/tenantLimit.repository";
import {RoomBatchGenerateService} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {RoomEntity} from "@/server/rooms/domain/entities/room.entity";
import {RoomBatchCreateCommand} from "@/server/rooms/applications/dto/room.dto";
import {
    RoomBatchAfterSetupError,
    RoomBatchLimitExceededError,
    RoomBatchNameExistError,
    RoomBatchUnassignedError,
    RoomBatchUnknownRoomNumberError,
    RoomLimitExceededError,
    RoomPlanExpiredError,
} from "@/server/rooms/domain/errors/rooms.error";

export const ROOM_BATCH_LIMIT = 300;

export class RoomBatchCreateOrchestrator {
    constructor(
        private readonly roomRepository: IRoomRepository,
        private readonly generateService: RoomBatchGenerateService,
        private readonly tenantLimitRepository: ITenantLimitRepository,
    ) {
    }

    async execute(command: RoomBatchCreateCommand): Promise<{ count: number }> {
        const workSpaceId = command.workSpaceId as string;

        // APP-20 (D4) — วิซาร์ดใช้ได้เฉพาะหอที่ยังไม่มีห้อง (= ขั้นสร้างห้องของการตั้งค่าครั้งแรก) นับต่อหอ
        // กันสร้างชุดใหม่ทับห้องเดิมจนชื่อชน — หลังจากนั้นเพิ่มทีละห้องที่ /rooms (docs/feature/launch/phase1-sales-launch.md § 5)
        if (await this.roomRepository.existsByWorkSpaceId(workSpaceId)) {
            throw new RoomBatchAfterSetupError();
        }

        const totalRequested = command.buildings
            .flatMap((building) => building.floors)
            .reduce((sum, floor) => sum + floor.roomCount, 0);
        if (totalRequested > ROOM_BATCH_LIMIT) {
            throw new RoomBatchLimitExceededError();
        }

        // เช็ค plan limit ด้วยยอดรวม "ห้องที่มีอยู่แล้ว + ห้องที่ขอสร้างใน batch นี้" — กัน bypass limit
        // ผ่านการสร้างทีเดียวหลายห้อง (ดู Rule G ใน docs/feature/tenant/plan-subscription-trial.md)
        const currentCount = await this.roomRepository.countByTenantId(command.tenantId as string);
        const {allowed, reason} = await this.tenantLimitRepository.checkCanCreateRoom({
            workSpaceId, currentCount, requestedCount: totalRequested,
        });
        if (!allowed) {
            throw reason === 'TENANT_EXPIRED' ? new RoomPlanExpiredError() : new RoomLimitExceededError();
        }

        const generated = this.generateService.generate({
            includeBuildingName: command.includeBuildingName,
            includeFloorNumber: command.includeFloorNumber,
            excludedLocalSeqNumbers: command.excludedLocalSeqNumbers,
            buildings: command.buildings,
        });
        const generatedNames = generated.map((room) => room.name);
        const generatedNameSet = new Set(generatedNames);

        const priceByName = new Map<string, number>();
        const assignedCount = new Map<string, number>();
        const unknownNames: string[] = [];
        for (const tier of command.priceTiers) {
            for (const name of tier.roomNumbers) {
                if (!generatedNameSet.has(name)) {
                    unknownNames.push(name);
                    continue;
                }
                assignedCount.set(name, (assignedCount.get(name) ?? 0) + 1);
                priceByName.set(name, tier.baseRent);
            }
        }
        // ห้องที่ต้องตั้ง status = OCCUPIED — เช็คร่วมกับ priceTiers ด้านบนว่าอ้างถึงห้องที่ generate จริง
        // เท่านั้น (reuse RoomBatchUnknownRoomNumberError เดิม) ห้องที่ไม่ถูกระบุในนี้ทั้งหมดเป็น VACANT
        const occupiedSet = new Set(command.occupiedRoomNumbers);
        for (const name of command.occupiedRoomNumbers) {
            if (!generatedNameSet.has(name)) {
                unknownNames.push(name);
            }
        }
        if (unknownNames.length > 0) {
            throw new RoomBatchUnknownRoomNumberError(unknownNames);
        }

        const unassignedOrDuplicate = generatedNames.filter((name) => (assignedCount.get(name) ?? 0) !== 1);
        if (unassignedOrDuplicate.length > 0) {
            throw new RoomBatchUnassignedError(unassignedOrDuplicate);
        }

        const existingNames = await this.roomRepository.findExistByNames(generatedNames, workSpaceId);
        if (existingNames.length > 0) {
            throw new RoomBatchNameExistError(existingNames);
        }

        const entities = generated.map((room) => RoomEntity.create({
            name: room.name,
            baseRent: priceByName.get(room.name) as number,
            workSpaceId,
            tenantId: command.tenantId,
            roomTypeId: 0,
            status: occupiedSet.has(room.name) ? "OCCUPIED" : "VACANT",
        }));

        const created = await this.roomRepository.createMany(entities);
        return {count: created.length};
    }
}
