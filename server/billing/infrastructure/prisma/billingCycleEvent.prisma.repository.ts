import {Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {BillingCycleEventEntity, BillingCycleEventProps} from "@/server/billing/domain/entities/billingCycleEvent.entity";
import {IBillingCycleEventRepository} from "@/server/billing/domain/repositories/billingCycleEvent.repository";
import {IProfileNameRepository} from "@/server/billing/domain/contracts/profileName.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";

// เฉพาะ roomId ของ invoice (ตารางของ billing) — ชื่อห้อง resolve ผ่าน RoomPublicService แทน join Invoice.room (phase 5b)
const eventInclude = {
    invoice: {select: {roomId: true}},
} satisfies Prisma.BillingCycleEventInclude;

type BillingCycleEventWithRelations = Prisma.BillingCycleEventGetPayload<{include: typeof eventInclude}>;

export class BillingCycleEventPrismaRepository implements IBillingCycleEventRepository {
    constructor(
        private readonly client: PrismaClient,
        private readonly profileNameRepository: IProfileNameRepository,
        private readonly roomNameRepository: Pick<IRoomRepository, 'findNamesByIds'>,
    ) {
    }

    public async listByCycle(billingCycleId: string, workSpaceId: string): Promise<BillingCycleEventProps[]> {
        const rows = await this.client.billingCycleEvent.findMany({
            where: {billingCycleId}, // FK จริง — ไม่ต้อง resolve id set/allowlist เองเหมือนตอนอ่านจาก logger.AuditLog
            orderBy: {createdAt: 'desc'},
            include: eventInclude,
        });

        // actorId เป็น scalar เท่านั้น ไม่มี @relation ไป Profile ที่ระดับ schema (ห้าม join ข้าม domain
        // billing -> users ที่ระดับ FK — ดูคอมเมนต์ใน prisma/schema/billing.prisma) จึง resolve ชื่อผู้ดำเนินการ
        // ผ่าน Cross-Domain DI + Public Service (server/users/di/profilePublic.container.ts) แทนการ query
        // ตาราง profile ตรงๆ (billing ต้องไม่รู้จัก schema ภายในของ users domain รวมถึง firstName/lastName
        // ที่เข้ารหัสไว้แล้ว — ดู docs/feature/users/encrypt-sensitive-profile-data.md)
        const actorIds = [...new Set(rows.map((row) => row.actorId).filter((id): id is string => !!id))];
        const profiles = actorIds.length ? await this.profileNameRepository.findNamesByIds(actorIds) : [];
        const actorNameById = new Map(profiles.map((p) => [p.id, p.fullName]));

        // ชื่อห้องแบบ batch ครั้งเดียว รวมห้องที่ถูกลบภายหลัง (เป็นประวัติ) — ดู docs/fix/architecture/phase5b-billing-room-boundary.md
        const roomIds = [...new Set(rows.map((row) => row.invoice?.roomId).filter((id): id is string => !!id))];
        const rooms = roomIds.length ? await this.roomNameRepository.findNamesByIds(roomIds, workSpaceId) : [];
        const roomNameById = new Map(rooms.map((room) => [room.id, room.name]));

        return rows.map((row) => this.toDomain(row, actorNameById, roomNameById).toJSON());
    }

    private toDomain(row: BillingCycleEventWithRelations, actorNameById: Map<string, string>, roomNameById: Map<string, string>): BillingCycleEventEntity {
        return BillingCycleEventEntity.create({
            id: row.id,
            action: row.action,
            billingCycleId: row.billingCycleId,
            invoiceId: row.invoiceId,
            roomNumber: row.invoice ? roomNameById.get(row.invoice.roomId) ?? null : null,
            actorId: row.actorId,
            actorName: row.actorId ? actorNameById.get(row.actorId) ?? null : null,
            metadata: row.metadata as Record<string, unknown> | null,
            createdAt: row.createdAt,
        });
    }
}
