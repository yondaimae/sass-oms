import {describe, it, expect, vi} from 'vitest';
import {InvoiceStaleDraftCheck} from './invoiceStaleDraftCheck.service';
import {BillingCalculationService} from '@/server/billing/domain/services/billingCalculation.service';
import {InvoiceStaleDraftFinder} from '@/server/billing/domain/services/invoiceStaleDraft.service';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {InvoiceProps} from '@/server/billing/domain/entities/invoice.entity';
import {InvoiceDraftStaleError} from '@/server/billing/domain/errors/billing.error';

const invoice = (id: string, roomId: string, status: InvoiceProps['status'], water: {sourceId: string; amount: number}): InvoiceProps => ({
    id, roomId, status, billingCycleId: 'cycle-1', grandTotal: 3000 + water.amount,
    items: [
        {name: 'ค่าเช่าห้อง', category: 'BASE_RENT', amount: 3000, isActive: true},
        {name: 'ค่าน้ำ', category: 'UTILITY', sourceId: water.sourceId, amount: water.amount, isActive: true},
    ],
});

const cycle = (invoices: InvoiceProps[]) => new BillingCycleEntity({
    id: 'cycle-1', workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026, status: 'DRAFT', totalAmount: 0,
    startDate: new Date(2026, 8, 26), endDate: new Date(2026, 9, 25), dueDate: new Date(2026, 10, 5), invoices,
} as never);

const make = (invoices: InvoiceProps[], readings: {roomId: string; id: string; totalAmount: number}[]) => {
    const billingCycleRepository = {
        findByMonth: vi.fn().mockResolvedValue(cycle(invoices)),
        fetchGenerationData: vi.fn().mockImplementation(async (_ws: string, rooms: {id: string; baseRent: number}[]) => ({
            rooms: rooms.map((r) => ({roomId: r.id, baseRent: r.baseRent, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []})),
            commonExpenses: [],
        })),
    };
    const roomRepository = {
        findLiveRentsByWorkSpaceId: vi.fn().mockImplementation(async (_ws: string, ids: string[]) => ids.map((id) => ({id, baseRent: 3000}))),
    };
    const meterReadingRepository = {
        findByCycle: vi.fn().mockResolvedValue(readings.map((r) => ({...r, type: 'WATER', isActive: true}))),
    };
    const check = new InvoiceStaleDraftCheck(billingCycleRepository, roomRepository, meterReadingRepository as never,
        new BillingCalculationService(), new InvoiceStaleDraftFinder());
    return {check, billingCycleRepository, roomRepository, meterReadingRepository};
};

// Rule E — docs/fix/billing/rate-change-flow.md
describe('InvoiceStaleDraftCheck', () => {
    it('Rule E: lists only drafts whose reading was repriced, recomputing the cycle month once', async () => {
        const {check, roomRepository, meterReadingRepository} = make([
            invoice('inv-1', 'room-1', 'DRAFT', {sourceId: 'reading-1', amount: 80}),
            invoice('inv-2', 'room-2', 'DRAFT', {sourceId: 'reading-2', amount: 80}),
        ], [
            {roomId: 'room-1', id: 'reading-1b', totalAmount: 70},
            {roomId: 'room-2', id: 'reading-2', totalAmount: 80},
        ]);

        const stale = await check.findStale('ws-1', 10, 2026);

        expect(stale.map((s) => s.invoiceId)).toEqual(['inv-1']);
        expect(stale[0].expected.grandTotal).toBe(3070);
        expect(roomRepository.findLiveRentsByWorkSpaceId).toHaveBeenCalledTimes(1);
        expect(meterReadingRepository.findByCycle).toHaveBeenCalledWith('ws-1', ['room-1', 'room-2'], 10, 2026);
    });

    it('never treats a published or paid bill as stale (published bills never change)', async () => {
        const {check} = make([invoice('inv-1', 'room-1', 'PUBLISHED', {sourceId: 'reading-1', amount: 80})],
            [{roomId: 'room-1', id: 'reading-1b', totalAmount: 70}]);

        expect(await check.findStale('ws-1', 10, 2026)).toEqual([]);
    });

    it('reads nothing more when the cycle has no draft', async () => {
        const {check, meterReadingRepository} = make([], []);

        expect(await check.findStale('ws-1', 10, 2026)).toEqual([]);
        expect(meterReadingRepository.findByCycle).not.toHaveBeenCalled();
    });

    it('Rule E: refuses with InvoiceDraftStaleError when a draft being published is stale', async () => {
        const {check} = make([invoice('inv-1', 'room-1', 'DRAFT', {sourceId: 'reading-1', amount: 80})],
            [{roomId: 'room-1', id: 'reading-1b', totalAmount: 70}]);

        await expect(check.assertFresh('ws-1', 10, 2026)).rejects.toBeInstanceOf(InvoiceDraftStaleError);
    });

    it('checks only the bill being published when given its id', async () => {
        const {check} = make([
            invoice('inv-1', 'room-1', 'DRAFT', {sourceId: 'reading-1', amount: 80}),
            invoice('inv-2', 'room-2', 'DRAFT', {sourceId: 'reading-2', amount: 80}),
        ], [
            {roomId: 'room-1', id: 'reading-1b', totalAmount: 70},
            {roomId: 'room-2', id: 'reading-2', totalAmount: 80},
        ]);

        await expect(check.assertFresh('ws-1', 10, 2026, ['inv-2'])).resolves.toBeUndefined();
    });
});
