import {describe, it, expect, vi} from 'vitest';
import {BillingCycleEventPrismaRepository} from './billingCycleEvent.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {IProfileNameRepository} from '@/server/billing/domain/contracts/profileName.repository';

const makePrisma = (rows: unknown[]) =>
    ({
        billingCycleEvent: {
            findMany: vi.fn().mockResolvedValue(rows),
        },
    }) as unknown as PrismaClient;

const makeProfileNameRepository = (names: { id: string; fullName: string }[] = []): IProfileNameRepository => ({
    findNamesByIds: vi.fn().mockResolvedValue(names),
});

// ชื่อห้องผ่าน RoomPublicService (รวมห้องที่ถูกลบแล้ว) แทน invoice.room — phase 5b
const makeRoomNames = (names: { id: string; name: string }[] = [{id: 'room-1', name: 'A101'}]) => ({
    findNamesByIds: vi.fn().mockResolvedValue(names),
});

const CYCLE_LEVEL_ROW = {
    id: 'evt-1',
    action: 'PUBLISH',
    billingCycleId: 'cycle-1',
    invoiceId: null,
    actorId: 'actor-1',
    invoice: null,
    metadata: null,
    createdAt: new Date('2026-07-05'),
};

const INVOICE_LEVEL_ROW = {
    id: 'evt-2',
    action: 'INVOICE_MARK_PAID',
    billingCycleId: 'cycle-1',
    invoiceId: 'inv-1',
    actorId: 'actor-1',
    invoice: {roomId: 'room-1'},
    metadata: null,
    createdAt: new Date('2026-07-06'),
};

const REVISE_ROW = {
    id: 'evt-3',
    action: 'INVOICE_ITEM_REVISE',
    billingCycleId: 'cycle-1',
    invoiceId: 'inv-1',
    actorId: 'actor-1',
    invoice: {roomId: 'room-1'},
    metadata: {reason: 'ปรับค่าน้ำ', updatedCount: 1, deletedCount: 0, createdCount: 0},
    createdAt: new Date('2026-07-07'),
};

const ACTOR_PROFILE_NAME = {id: 'actor-1', fullName: 'Phattara Kiantong'};

describe('BillingCycleEventPrismaRepository.listByCycle', () => {
    it('filters strictly by billingCycleId via the FK column', async () => {
        const prisma = makePrisma([INVOICE_LEVEL_ROW]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository([ACTOR_PROFILE_NAME]), makeRoomNames());

        await repo.listByCycle('cycle-1', 'ws-1');

        expect(prisma.billingCycleEvent.findMany).toHaveBeenCalledWith(
            expect.objectContaining({where: {billingCycleId: 'cycle-1'}}),
        );
    });

    it('maps a cycle-level event (no invoice) with roomNumber null', async () => {
        const prisma = makePrisma([CYCLE_LEVEL_ROW]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository([ACTOR_PROFILE_NAME]), makeRoomNames());

        const [event] = await repo.listByCycle('cycle-1', 'ws-1');

        expect(event.action).toBe('PUBLISH');
        expect(event.invoiceId).toBeNull();
        expect(event.roomNumber).toBeNull();
        expect(event.actorName).toBe('Phattara Kiantong');
    });

    it('maps an invoice-level event with the room name of its invoice', async () => {
        const prisma = makePrisma([INVOICE_LEVEL_ROW]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository([ACTOR_PROFILE_NAME]), makeRoomNames());

        const [event] = await repo.listByCycle('cycle-1', 'ws-1');

        expect(event.invoiceId).toBe('inv-1');
        expect(event.roomNumber).toBe('A101');
    });

    it('resolves actorName via IProfileNameRepository (no schema-level relation to Profile, no raw cross-domain query)', async () => {
        const prisma = makePrisma([INVOICE_LEVEL_ROW]);
        const profileNameRepository = makeProfileNameRepository([ACTOR_PROFILE_NAME]);
        const repo = new BillingCycleEventPrismaRepository(prisma, profileNameRepository, makeRoomNames());

        await repo.listByCycle('cycle-1', 'ws-1');

        expect(profileNameRepository.findNamesByIds).toHaveBeenCalledWith(['actor-1']);
    });

    it('skips the profile name lookup entirely when no event has an actorId', async () => {
        const systemRow = {...CYCLE_LEVEL_ROW, actorId: null};
        const prisma = makePrisma([systemRow]);
        const profileNameRepository = makeProfileNameRepository();
        const repo = new BillingCycleEventPrismaRepository(prisma, profileNameRepository, makeRoomNames());

        const [event] = await repo.listByCycle('cycle-1', 'ws-1');

        expect(profileNameRepository.findNamesByIds).not.toHaveBeenCalled();
        expect(event.actorName).toBeNull();
    });

    it('maps metadata for INVOICE_ITEM_REVISE events and leaves it null for others', async () => {
        const prisma = makePrisma([REVISE_ROW, INVOICE_LEVEL_ROW]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository([ACTOR_PROFILE_NAME]), makeRoomNames());

        const [revise, markPaid] = await repo.listByCycle('cycle-1', 'ws-1');

        expect(revise.metadata).toEqual({reason: 'ปรับค่าน้ำ', updatedCount: 1, deletedCount: 0, createdCount: 0});
        expect(markPaid.metadata).toBeNull();
    });

    it('orders by createdAt desc', async () => {
        const prisma = makePrisma([]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository(), makeRoomNames());

        await repo.listByCycle('cycle-1', 'ws-1');

        expect(prisma.billingCycleEvent.findMany).toHaveBeenCalledWith(
            expect.objectContaining({orderBy: {createdAt: 'desc'}}),
        );
    });

    // phase 5b — ไม่ join Invoice.room (relation ข้าม domain ถูกถอด) — ดู docs/fix/architecture/phase5b-billing-room-boundary.md
    it('Rule G: shows the room name of each invoice event, resolved in one batch, even for a room deleted since', async () => {
        const otherRoomRow = {...INVOICE_LEVEL_ROW, id: 'evt-4', invoiceId: 'inv-2', invoice: {roomId: 'room-deleted'}};
        const prisma = makePrisma([INVOICE_LEVEL_ROW, REVISE_ROW, otherRoomRow, CYCLE_LEVEL_ROW]);
        const roomNames = makeRoomNames([{id: 'room-1', name: 'A101'}, {id: 'room-deleted', name: 'B202'}]);
        const repo = new BillingCycleEventPrismaRepository(prisma, makeProfileNameRepository([ACTOR_PROFILE_NAME]), roomNames);

        const events = await repo.listByCycle('cycle-1', 'ws-1');

        expect(roomNames.findNamesByIds).toHaveBeenCalledTimes(1);
        expect(roomNames.findNamesByIds).toHaveBeenCalledWith(['room-1', 'room-deleted'], 'ws-1');
        expect(events.map((e) => e.roomNumber)).toEqual(['A101', 'A101', 'B202', null]);
        expect(JSON.stringify(vi.mocked(prisma.billingCycleEvent.findMany).mock.calls[0][0])).not.toContain('"room"');
    });

    it('skips the room name lookup when no event belongs to an invoice', async () => {
        const roomNames = makeRoomNames();
        const repo = new BillingCycleEventPrismaRepository(makePrisma([CYCLE_LEVEL_ROW]), makeProfileNameRepository([ACTOR_PROFILE_NAME]), roomNames);

        await repo.listByCycle('cycle-1', 'ws-1');

        expect(roomNames.findNamesByIds).not.toHaveBeenCalled();
    });
});

