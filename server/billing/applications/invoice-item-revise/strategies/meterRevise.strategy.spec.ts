import {describe, it, expect, vi} from 'vitest';
import {MeterInvoiceReviseStrategy} from './meterRevise.strategy';
import {IMeterRecordReviseRepository} from '@/server/billing/domain/contracts/meterRecordRevise.repository';
import {InvoiceItemProps} from '@/server/billing/domain/entities/invoiceItem.entity';

const makeItem = (overrides: Partial<InvoiceItemProps> = {}): InvoiceItemProps => ({
    id: 'item-1',
    invoiceId: 'invoice-1',
    name: 'ค่าน้ำประปา',
    amount: 540,
    category: 'UTILITY',
    sourceId: 'meter-record-1',
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    actorId: 'actor-1',
    ...overrides,
});

const makeRepo = (): IMeterRecordReviseRepository => ({
    reviseCorrection: vi.fn().mockResolvedValue({sourceId: 'meter-record-2', amount: 720}),
    createForInvoice: vi.fn().mockResolvedValue({sourceId: 'meter-record-new-1', amount: 320}),
});

describe('MeterInvoiceReviseStrategy', () => {
    describe('revise', () => {
        it('calls reviseCorrection with the item sourceId as previousSourceId', async () => {
            const repo = makeRepo();
            const strategy = new MeterInvoiceReviseStrategy(repo);
            await strategy.revise(makeItem({sourceId: 'meter-record-1'}), {newPrevReading: 10, newCurrReading: 50}, {
                workSpaceId: 'ws-1',
                actorId: 'actor-2',
            });
            expect(repo.reviseCorrection).toHaveBeenCalledWith({
                previousSourceId: 'meter-record-1',
                newPrevReading: 10,
                newCurrReading: 50,
                actorId: 'actor-2',
                workSpaceId: 'ws-1',
            });
        });

        it('returns mode: computed with the amount and sourceId from reviseCorrection', async () => {
            const strategy = new MeterInvoiceReviseStrategy(makeRepo());
            const result = await strategy.revise(makeItem(), {newPrevReading: 10, newCurrReading: 50}, {
                workSpaceId: 'ws-1',
                actorId: 'actor-1',
            });
            expect(result).toEqual({mode: 'computed', amount: 720, sourceId: 'meter-record-2'});
        });

        it('throws when the item has no sourceId', async () => {
            const strategy = new MeterInvoiceReviseStrategy(makeRepo());
            await expect(strategy.revise(makeItem({sourceId: null}), {newPrevReading: 10, newCurrReading: 50}, {
                workSpaceId: 'ws-1',
                actorId: 'actor-1',
            })).rejects.toThrow('InvoiceItem is missing sourceId required for meter revise');
        });
    });

    describe('create', () => {
        const ctx = {workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2026-06'};

        it('splits ctx.cycleMonth "YYYY-MM" into cycleYear/cycleMonth and calls createForInvoice with roomId', async () => {
            const repo = makeRepo();
            const strategy = new MeterInvoiceReviseStrategy(repo);
            await strategy.create('room-1', {type: 'ELECTRIC', prevReading: 10, currReading: 50}, ctx);
            expect(repo.createForInvoice).toHaveBeenCalledWith({
                roomId: 'room-1',
                type: 'ELECTRIC',
                prevReading: 10,
                currReading: 50,
                cycleMonth: 6,
                cycleYear: 2026,
                actorId: 'actor-1',
                workSpaceId: 'ws-1',
            });
        });

        it('returns name "ค่าไฟฟ้า" for type ELECTRIC', async () => {
            const strategy = new MeterInvoiceReviseStrategy(makeRepo());
            const result = await strategy.create('room-1', {type: 'ELECTRIC', prevReading: 10, currReading: 50}, ctx);
            expect(result.name).toBe('ค่าไฟฟ้า');
        });

        it('returns name "ค่าน้ำประปา" for type WATER', async () => {
            const strategy = new MeterInvoiceReviseStrategy(makeRepo());
            const result = await strategy.create('room-1', {type: 'WATER', prevReading: 10, currReading: 50}, ctx);
            expect(result.name).toBe('ค่าน้ำประปา');
        });

        it('returns the amount and sourceId from createForInvoice', async () => {
            const repo = makeRepo();
            vi.mocked(repo.createForInvoice).mockResolvedValueOnce({sourceId: 'reading-new-1', amount: 320});
            const strategy = new MeterInvoiceReviseStrategy(repo);
            const result = await strategy.create('room-1', {type: 'ELECTRIC', prevReading: 10, currReading: 50}, ctx);
            expect(result).toEqual({name: 'ค่าไฟฟ้า', amount: 320, sourceId: 'reading-new-1'});
        });

        it('throws a zod error when currReading is less than prevReading', async () => {
            const repo = makeRepo();
            const strategy = new MeterInvoiceReviseStrategy(repo);
            await expect(strategy.create('room-1', {type: 'ELECTRIC', prevReading: 50, currReading: 10}, ctx))
                .rejects.toThrow();
            expect(repo.createForInvoice).not.toHaveBeenCalled();
        });
    });
});
