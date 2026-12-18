import {describe, it, expect, vi} from 'vitest';
import {MeterEditableGuardService} from './meterEditableGuard.service';
import {IBillingCycleUpdateRepository} from '@/server/meter/domain/contracts/billingCycleUpdate.repository';
import {MeterRecordBillingCycleLockedError} from '@/server/meter/domain/errors/meter.error';

// Rule G — มิเตอร์ล็อกต่อห้องตามบิลที่ยังอยู่ (docs/fix/billing/draft-bill-delete-and-recreate.md)
const makeBillingCycleRepo = (invoicedRoomIds: string[]): IBillingCycleUpdateRepository => ({
    findRoomIdsWithLiveInvoice: vi.fn().mockResolvedValue(invoicedRoomIds),
});

describe('MeterEditableGuardService.assertEditable()', () => {
    it('locks a room that has a live invoice in the month', async () => {
        const guard = new MeterEditableGuardService(makeBillingCycleRepo(['room-101', 'room-102']));
        await expect(guard.assertEditable('ws-1', 6, 2025, ['room-101']))
            .rejects.toBeInstanceOf(MeterRecordBillingCycleLockedError);
    });

    it('unlocks a room whose draft invoice was deleted while other rooms stay locked', async () => {
        const guard = new MeterEditableGuardService(makeBillingCycleRepo(['room-102']));
        await expect(guard.assertEditable('ws-1', 6, 2025, ['room-101'])).resolves.toBeUndefined();
        await expect(guard.assertEditable('ws-1', 6, 2025, ['room-102']))
            .rejects.toBeInstanceOf(MeterRecordBillingCycleLockedError);
    });

    it('unlocks every room when the cycle was deleted', async () => {
        const guard = new MeterEditableGuardService(makeBillingCycleRepo([]));
        await expect(guard.assertEditable('ws-1', 6, 2025, ['room-101', 'room-102'])).resolves.toBeUndefined();
    });

    it('rejects the whole request when any requested room is still invoiced', async () => {
        const guard = new MeterEditableGuardService(makeBillingCycleRepo(['room-102']));
        await expect(guard.assertEditable('ws-1', 6, 2025, ['room-101', 'room-102']))
            .rejects.toBeInstanceOf(MeterRecordBillingCycleLockedError);
    });

    it('asks billing for the invoiced rooms of the given workspace and month', async () => {
        const repo = makeBillingCycleRepo([]);
        await new MeterEditableGuardService(repo).assertEditable('ws-1', 6, 2025, ['room-101']);
        expect(repo.findRoomIdsWithLiveInvoice).toHaveBeenCalledWith('ws-1', 6, 2025);
    });
});
