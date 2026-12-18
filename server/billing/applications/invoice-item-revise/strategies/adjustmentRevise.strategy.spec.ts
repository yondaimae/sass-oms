import {describe, it, expect, vi} from 'vitest';
import {AdjustmentInvoiceReviseStrategy} from './adjustmentRevise.strategy';
import {IAdjustmentRepository} from '@/server/billing/domain/repositories/adjustment.repository';
import {InvoiceItemProps} from '@/server/billing/domain/entities/invoiceItem.entity';

const makeItem = (overrides: Partial<InvoiceItemProps> = {}): InvoiceItemProps => ({
    id: 'item-1',
    invoiceId: 'invoice-1',
    name: 'ส่วนลด',
    amount: -500,
    category: 'ADJUSTMENT',
    sourceId: 'adj-1',
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    actorId: 'actor-1',
    ...overrides,
});

const makeRepo = (): IAdjustmentRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    findOverlapping: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn().mockResolvedValue({sourceId: 'adj-2', amount: -600}),
    createForInvoice: vi.fn().mockResolvedValue({sourceId: 'adj-new-1', amount: 200}),
    deactivateSource: vi.fn(),
});

describe('AdjustmentInvoiceReviseStrategy', () => {
    describe('revise', () => {
        it('negates the amount for DISCOUNT before calling reviseCorrection', async () => {
            const repo = makeRepo();
            const strategy = new AdjustmentInvoiceReviseStrategy(repo);
            await strategy.revise(makeItem(), {name: 'ส่วนลดใหม่', amount: 600, type: 'DISCOUNT'}, {workSpaceId: 'ws-1', actorId: 'actor-2'});
            expect(repo.reviseCorrection).toHaveBeenCalledWith({
                previousSourceId: 'adj-1', name: 'ส่วนลดใหม่', amount: -600, type: 'DISCOUNT',
                actorId: 'actor-2', workSpaceId: 'ws-1',
            });
        });

        it('keeps the amount positive for SURCHARGE', async () => {
            const repo = makeRepo();
            const strategy = new AdjustmentInvoiceReviseStrategy(repo);
            await strategy.revise(makeItem(), {name: 'ค่าปรับ', amount: 300, type: 'SURCHARGE'}, {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(repo.reviseCorrection).toHaveBeenCalledWith(expect.objectContaining({amount: 300, type: 'SURCHARGE'}));
        });

        it('returns mode: computed with the amount and sourceId from reviseCorrection', async () => {
            const strategy = new AdjustmentInvoiceReviseStrategy(makeRepo());
            const result = await strategy.revise(makeItem(), {name: 'ส่วนลด', amount: 600, type: 'DISCOUNT'}, {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(result).toEqual({mode: 'computed', amount: -600, sourceId: 'adj-2'});
        });

        it('throws when the item has no sourceId', async () => {
            const strategy = new AdjustmentInvoiceReviseStrategy(makeRepo());
            await expect(strategy.revise(makeItem({sourceId: null}), {name: 'x', amount: 1, type: 'DISCOUNT'}, {workSpaceId: 'ws-1', actorId: 'actor-1'}))
                .rejects.toThrow('InvoiceItem is missing sourceId required for adjustment revise');
        });
    });

    describe('create', () => {
        it('negates the amount for DISCOUNT and passes roomId/cycleMonth through', async () => {
            const repo = makeRepo();
            const strategy = new AdjustmentInvoiceReviseStrategy(repo);
            await strategy.create('room-1', {name: 'ส่วนลดพิเศษ', amount: 200, type: 'DISCOUNT'}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(repo.createForInvoice).toHaveBeenCalledWith({
                roomId: 'room-1', name: 'ส่วนลดพิเศษ', amount: -200, type: 'DISCOUNT', cycleMonth: '2026-06',
                actorId: 'actor-1', workSpaceId: 'ws-1',
            });
        });

        it('returns the name, amount, and sourceId from createForInvoice', async () => {
            const strategy = new AdjustmentInvoiceReviseStrategy(makeRepo());
            const result = await strategy.create('room-1', {name: 'ค่าปรับ', amount: 200, type: 'SURCHARGE'}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(result).toEqual({name: 'ค่าปรับ', amount: 200, sourceId: 'adj-new-1'});
        });
    });

    describe('deactivateSource', () => {
        it('delegates to the repository with workSpaceId from context', async () => {
            const repo = makeRepo();
            const strategy = new AdjustmentInvoiceReviseStrategy(repo);
            await strategy.deactivateSource('adj-1', {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(repo.deactivateSource).toHaveBeenCalledWith('adj-1', 'ws-1');
        });
    });
});
