import {describe, it, expect, vi} from 'vitest';
import {specialChargeDateOfCycle} from '@/server/billing/domain/services/specialChargeDate.policy';
import {SpecialChargeInvoiceReviseStrategy} from './specialChargeRevise.strategy';
import {ISpecialChargeRepository} from '@/server/billing/domain/repositories/specialCharge.repository';
import {InvoiceItemProps} from '@/server/billing/domain/entities/invoiceItem.entity';

const makeItem = (overrides: Partial<InvoiceItemProps> = {}): InvoiceItemProps => ({
    id: 'item-1',
    invoiceId: 'invoice-1',
    name: 'ค่าทำกุญแจหาย',
    amount: 300,
    category: 'SPECIAL_CHARGE',
    sourceId: 'charge-1',
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    actorId: 'actor-1',
    ...overrides,
});

const makeRepo = (): ISpecialChargeRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn().mockResolvedValue({sourceId: 'charge-2', amount: 350}),
    createForInvoice: vi.fn().mockResolvedValue({sourceId: 'charge-new-1', amount: 200}),
    deactivateSource: vi.fn(),
});

describe('SpecialChargeInvoiceReviseStrategy', () => {
    describe('revise', () => {
        it('calls reviseCorrection with the sourceId, description, and amount', async () => {
            const repo = makeRepo();
            const strategy = new SpecialChargeInvoiceReviseStrategy(repo);
            await strategy.revise(makeItem(), {description: 'ค่าทำกุญแจหาย (แก้ไข)', amount: 350}, {workSpaceId: 'ws-1', actorId: 'actor-2'});
            expect(repo.reviseCorrection).toHaveBeenCalledWith({
                previousSourceId: 'charge-1', description: 'ค่าทำกุญแจหาย (แก้ไข)', amount: 350,
                actorId: 'actor-2', workSpaceId: 'ws-1',
            });
        });

        it('returns mode: computed with the amount and sourceId from reviseCorrection', async () => {
            const strategy = new SpecialChargeInvoiceReviseStrategy(makeRepo());
            const result = await strategy.revise(makeItem(), {description: 'ค่าทำกุญแจหาย', amount: 350}, {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(result).toEqual({mode: 'computed', amount: 350, sourceId: 'charge-2'});
        });

        it('throws when the item has no sourceId', async () => {
            const strategy = new SpecialChargeInvoiceReviseStrategy(makeRepo());
            await expect(strategy.revise(makeItem({sourceId: null}), {description: 'x', amount: 1}, {workSpaceId: 'ws-1', actorId: 'actor-1'}))
                .rejects.toThrow('InvoiceItem is missing sourceId required for special charge revise');
        });
    });

    describe('create', () => {
        // docs/fix/billing/special-charge-cycle-date.md — ลงวันที่ที่ generation ของเดือนรอบอ่านเจอ ไม่ใช่วันเริ่มรอบ
        it('Rule SC-B: dates a charge added through Edit Invoice on day 1 of the cycle month, so recreating the draft keeps it', async () => {
            const repo = makeRepo();
            const strategy = new SpecialChargeInvoiceReviseStrategy(repo);
            await strategy.create('room-1', {description: 'ค่าทำความสะอาด', amount: 200}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-10',
            });
            expect(repo.createForInvoice).toHaveBeenCalledWith({
                roomId: 'room-1', description: 'ค่าทำความสะอาด', amount: 200, occurredAt: specialChargeDateOfCycle(10, 2026),
                actorId: 'actor-1', workSpaceId: 'ws-1',
            });
        });

        it('returns the description as name, amount, and sourceId from createForInvoice', async () => {
            const strategy = new SpecialChargeInvoiceReviseStrategy(makeRepo());
            const result = await strategy.create('room-1', {description: 'ค่าทำความสะอาด', amount: 200}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06',
            });
            expect(result).toEqual({name: 'ค่าทำความสะอาด', amount: 200, sourceId: 'charge-new-1'});
        });
    });

    describe('deactivateSource', () => {
        it('delegates to the repository with workSpaceId from context, no intent = waive', async () => {
            const repo = makeRepo();
            const strategy = new SpecialChargeInvoiceReviseStrategy(repo);
            await strategy.deactivateSource('charge-1', {workSpaceId: 'ws-1', actorId: 'actor-1'});
            expect(repo.deactivateSource).toHaveBeenCalledWith('charge-1', 'ws-1', undefined);
        });

        it('passes intent: defer through to the repository', async () => {
            const repo = makeRepo();
            const strategy = new SpecialChargeInvoiceReviseStrategy(repo);
            await strategy.deactivateSource('charge-1', {workSpaceId: 'ws-1', actorId: 'actor-1'}, 'defer');
            expect(repo.deactivateSource).toHaveBeenCalledWith('charge-1', 'ws-1', 'defer');
        });
    });
});
