import {describe, it, expect, vi} from 'vitest';
import {RoomSubscriptionInvoiceReviseStrategy} from './roomSubscriptionRevise.strategy';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {InvoiceItemProps} from '@/server/billing/domain/entities/invoiceItem.entity';
import {RoomSubscriptionNameExistError} from '@/server/billing/domain/errors/billing.error';

const makeItem = (overrides: Partial<InvoiceItemProps> = {}): InvoiceItemProps => ({
    id: 'item-1',
    invoiceId: 'invoice-1',
    name: 'ค่าที่จอดรถ',
    amount: 200,
    category: 'SUBSCRIPTION',
    sourceId: 'sub-1',
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    actorId: 'actor-1',
    ...overrides,
});

const makeRepo = (): IRoomSubscriptionRepository => ({
    create: vi.fn(),
    createMany: vi.fn(),
    findById: vi.fn(),
    findByName: vi.fn(),
    findByNameAcrossRooms: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn().mockResolvedValue({sourceId: 'sub-2', amount: 250}),
    createForInvoice: vi.fn().mockResolvedValue({sourceId: 'sub-new-1', amount: 199}),
    deactivateSource: vi.fn(),
    findExistingNamesAcrossRooms: vi.fn().mockResolvedValue([]),
    findCurrentActive: vi.fn(),
    softDeleteMany: vi.fn(),
    replaceMany: vi.fn(),
});

describe('RoomSubscriptionInvoiceReviseStrategy', () => {
    describe('revise', () => {
        it('calls reviseCorrection with the sourceId and amount only', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await strategy.revise(makeItem(), {amount: 250}, {workSpaceId: 'ws-1', actorId: 'actor-2'});
            expect(repo.reviseCorrection).toHaveBeenCalledWith({
                previousSourceId: 'sub-1', amount: 250, actorId: 'actor-2', workSpaceId: 'ws-1',
            });
        });

        it('returns mode: computed with the amount and sourceId from reviseCorrection', async () => {
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(makeRepo());
            const result = await strategy.revise(makeItem(), {amount: 250}, {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(result).toEqual({mode: 'computed', amount: 250, sourceId: 'sub-2'});
        });

        // Rule B — ชื่อเป็น key ของกลุ่ม (หน้า Settings จัดกลุ่มตามชื่อ) แก้จากบิลไม่ได้
        it('rejects a subscription revise input that carries a name', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await expect(strategy.revise(makeItem(), {name: 'ค่าที่จอดรถ (แก้ไข)', amount: 250}, {workSpaceId: 'ws-1', actorId: 'actor-1'}))
                .rejects.toThrow();
            expect(repo.reviseCorrection).not.toHaveBeenCalled();
        });

        it('throws when the item has no sourceId', async () => {
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(makeRepo());
            await expect(strategy.revise(makeItem({sourceId: null}), {amount: 1}, {workSpaceId: 'ws-1', actorId: 'actor-1'}))
                .rejects.toThrow('InvoiceItem is missing sourceId required for room subscription revise');
        });
    });

    describe('create', () => {
        // Rule A — ห้องหนึ่งมีชื่อค่าบริการซ้ำไม่ได้ ไม่ว่าจะเพิ่มจากหน้า Settings หรือจากบิล
        it('rejects adding a subscription from the bill when the room already has that name', async () => {
            const repo = makeRepo();
            vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce(['room-1']);
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await expect(strategy.create('room-1', {name: 'ค่าที่จอดรถ', amount: 200}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            })).rejects.toBeInstanceOf(RoomSubscriptionNameExistError);
            expect(repo.createForInvoice).not.toHaveBeenCalled();
        });

        it('adds a subscription from the bill when the room does not have that name', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await strategy.create('room-1', {name: 'ค่าเน็ตเสริม', amount: 199}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(repo.findExistingNamesAcrossRooms).toHaveBeenCalledWith('ค่าเน็ตเสริม', ['room-1'], 'ws-1');
            expect(repo.createForInvoice).toHaveBeenCalled();
        });

        it('passes roomId/name/amount through to createForInvoice, ignoring cycleMonth', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await strategy.create('room-1', {name: 'ค่าเน็ตเสริม', amount: 199}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(repo.createForInvoice).toHaveBeenCalledWith({
                roomId: 'room-1', name: 'ค่าเน็ตเสริม', amount: 199, actorId: 'actor-1', workSpaceId: 'ws-1',
            });
        });

        it('returns the name, amount, and sourceId from createForInvoice', async () => {
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(makeRepo());
            const result = await strategy.create('room-1', {name: 'ค่าเน็ตเสริม', amount: 199}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(result).toEqual({name: 'ค่าเน็ตเสริม', amount: 199, sourceId: 'sub-new-1'});
        });
    });

    describe('deactivateSource', () => {
        it('delegates to the repository with workSpaceId from context, no intent = removeFromBill', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await strategy.deactivateSource('sub-1', {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(repo.deactivateSource).toHaveBeenCalledWith('sub-1', 'ws-1', undefined);
        });

        it('passes intent: cancelSubscription through to the repository', async () => {
            const repo = makeRepo();
            const strategy = new RoomSubscriptionInvoiceReviseStrategy(repo);
            await strategy.deactivateSource('sub-1', {workSpaceId: 'ws-1', actorId: 'actor-1'}, 'cancelSubscription');
            expect(repo.deactivateSource).toHaveBeenCalledWith('sub-1', 'ws-1', 'cancelSubscription');
        });
    });
});
