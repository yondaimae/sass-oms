import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {assertLiveRooms} from "@/server/billing/domain/services/billingRoomGuard.service";
import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {RoomSubscriptionGroupUpdateCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {RoomSubscriptionBillingCycleLockedError, RoomSubscriptionNameExistError} from "@/server/billing/domain/errors/billing.error";
import {RoomSubscriptionEditableGuardService} from "@/server/billing/domain/services/roomSubscriptionEditableGuard.service";

const ymOf = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

export class RoomSubscriptionGroupUpdateOrchestrator {
    constructor(
        private readonly roomSubscriptionRepository: IRoomSubscriptionRepository,
        private readonly roomSubscriptionEditableGuard: RoomSubscriptionEditableGuardService,
        private readonly roomRepository: IRoomRepository,
    ) {
    }

    public async execute(command: RoomSubscriptionGroupUpdateCommand): Promise<RoomSubscriptionEntity[]> {
        const workSpaceId = command.workSpaceId as string;
        const currentMembers = await this.roomSubscriptionRepository.findByNameAcrossRooms(command.originalName, workSpaceId);

        // whole-record lock ระดับกลุ่ม — มีสมาชิกแถวใดถูกล็อกอยู่ ห้ามแก้ทั้งกลุ่ม แม้แต่เพิ่ม/ลบห้องที่ไม่ได้ล็อกก็ตาม
        // (Rule 4) ดู docs/feature/billing/room-subscription-group-by-name.md — memoize ด้วย ym (เดือนที่สร้าง)
        // เพราะ isLocked() คำนวณจาก ym ของ createdAt เท่านั้น สมาชิกที่ถูกสร้างเดือนเดียวกันได้ผลลัพธ์เดียวกันเสมอ
        // ไม่ต้อง query ซ้ำ ดู docs/fix/billing/room-subscription-group-batch-writes.md
        const lockedYmCache = new Map<string, boolean>();
        for (const currentMember of currentMembers) {
            const ym = ymOf(currentMember.createdAt as Date);
            if (!lockedYmCache.has(ym)) {
                lockedYmCache.set(ym, await this.roomSubscriptionEditableGuard.isLocked(workSpaceId, currentMember.createdAt as Date));
            }
            if (lockedYmCache.get(ym)) {
                throw new RoomSubscriptionBillingCycleLockedError();
            }
        }

        // เปลี่ยนชื่อ (rename) ต้องไม่ชนชื่อรายการอื่นที่มีอยู่แล้วในห้องเป้าหมายห้องใดห้องหนึ่ง (Rule 8) — validate
        // ก่อนแก้ไขจริงทั้งหมด ห้าม rename บางส่วน — เดิมวนเรียก findByName() ทีละห้อง เปลี่ยนเป็น query เดียว
        // ข้ามทุกห้อง ดู docs/fix/billing/room-subscription-group-batch-writes.md
        if (command.name !== command.originalName) {
            const collisions = await this.roomSubscriptionRepository.findExistingNamesAcrossRooms(command.name, command.roomIds, workSpaceId);
            if (collisions.length > 0) {
                throw new RoomSubscriptionNameExistError();
            }
        }

        const currentRoomIds = new Set(currentMembers.map((currentMember) => currentMember.roomId));
        const desiredRoomIds = new Set(command.roomIds);

        const toAdd = command.roomIds.filter((roomId) => !currentRoomIds.has(roomId));
        const toRemove = currentMembers.filter((currentMember) => !desiredRoomIds.has(currentMember.roomId));
        const toKeep = currentMembers.filter((currentMember) => desiredRoomIds.has(currentMember.roomId));

        // ห้องที่เพิ่งติ๊กเข้ามาใหม่ต้องเป็นห้องที่ live ของ workspace — เช็คก่อนเขียนอะไรทั้งนั้น (phase 5b)
        await assertLiveRooms(this.roomRepository, toAdd, workSpaceId);

        const result: RoomSubscriptionEntity[] = [];

        // ห้องที่เพิ่งถูกติ๊กเข้ามาใหม่ → สร้างแถวใหม่พร้อมกันทุกห้องเป็น createMany เดียว (Rule 5) — เดิมวน
        // เรียก create() ทีละห้อง ทั้งที่ createMany() แบบ atomic มีอยู่แล้วในคลาสเดียวกัน (ใช้อยู่แล้วใน
        // group-create) ดู docs/fix/billing/room-subscription-group-batch-writes.md
        if (toAdd.length > 0) {
            const entities = toAdd.map((roomId) => RoomSubscriptionEntity.create({
                roomId,
                workSpaceId,
                name: command.name,
                amount: command.amount,
                isActive: command.isActive,
                reason: REASON_INITIAL,
                referenceId: null,
            }));
            const created = await this.roomSubscriptionRepository.createMany(entities);
            if (!created) {
                throw new Error('Failed to create room subscription');
            }
            result.push(...created);
        }

        // ห้องที่ถูกถอดติ๊กออก → soft-delete แถวเดิมทั้งหมดเป็น updateMany เดียว (Rule 6)
        if (toRemove.length > 0) {
            const removedIds = toRemove.map((currentMember) => currentMember.id as string);
            const deletedCount = await this.roomSubscriptionRepository.softDeleteMany(removedIds, workSpaceId);
            if (deletedCount !== removedIds.length) {
                throw new Error('Failed to delete room subscription');
            }
        }

        // ห้องที่ยังเป็นสมาชิกอยู่เหมือนเดิม → chain-replace เฉพาะแถวที่ค่าจริงเปลี่ยนไปเป็น replaceMany เดียว
        // (Rule 7) — correlate ผลลัพธ์กลับไปหา toKeep เดิมด้วย referenceId (natural key) เพื่อคง order ของ
        // result เดิมไว้ (ไม่อิง order ที่ replaceMany คืนมา) ดู docs/fix/billing/room-subscription-group-batch-writes.md
        const changed = toKeep.filter((currentMember) => currentMember.name !== command.name
            || currentMember.amount !== command.amount
            || currentMember.isActive !== command.isActive);
        let replacedById = new Map<string, RoomSubscriptionEntity>();
        if (changed.length > 0) {
            const changes = changed.map((currentMember) => ({
                itemId: currentMember.id as string,
                roomId: currentMember.roomId,
                name: command.name,
                amount: command.amount,
                isActive: command.isActive,
            }));
            const replaced = await this.roomSubscriptionRepository.replaceMany(changes, workSpaceId);
            if (!replaced) {
                throw new Error('Failed to update room subscription');
            }
            replacedById = new Map(replaced.map((entity) => [entity.toJSON().referenceId as string, entity]));
        }
        for (const currentMember of toKeep) {
            result.push(replacedById.get(currentMember.id as string) ?? currentMember);
        }

        return result;
    }
}
