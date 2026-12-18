import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanSlipCleanupRunOrchestrator} from './tenantPlanSlipCleanupRun.orchestrator';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';

// A6 — job รายวันเก็บกวาดสลิปค่าแผนที่อัปโหลดแล้วไม่ได้แนบ (docs/fix/security/slip-upload-abuse.md)
const NOW = new Date('2026-10-24T20:30:00.000Z');
const CUTOFF = new Date('2026-10-23T20:30:00.000Z'); // 24 ชม.

const make = () => {
    const tenantRepository = {findReferencedPlanPurchaseSlips: vi.fn().mockResolvedValue([])};
    const storage = {
        listUnclaimedUploads: vi.fn().mockResolvedValue([]),
        claimUpload: vi.fn().mockResolvedValue(true),
        purgeUnclaimedUploads: vi.fn().mockImplementation(async (_bucket: string, paths: string[]) => ({deleted: paths.length})),
    };
    return {tenantRepository, storage, orchestrator: new TenantPlanSlipCleanupRunOrchestrator(tenantRepository as never, storage as never)};
};

describe('TenantPlanSlipCleanupRunOrchestrator', () => {
    let t: ReturnType<typeof make>;
    beforeEach(() => {
        t = make();
    });

    it('Rule I: deletes plan slips uploaded more than 24 hours ago that no order references', async () => {
        t.storage.listUnclaimedUploads.mockResolvedValueOnce(['plan-purchases/ws-1/a.png', 'plan-purchases/ws-2/b.png']);

        const result = await t.orchestrator.execute(NOW);

        expect(t.storage.listUnclaimedUploads).toHaveBeenCalledWith(PLATFORM_SLIP_BUCKET, CUTOFF, 100);
        expect(t.storage.purgeUnclaimedUploads).toHaveBeenCalledWith(PLATFORM_SLIP_BUCKET, ['plan-purchases/ws-1/a.png', 'plan-purchases/ws-2/b.png']);
        expect(result).toEqual({deleted: 2, kept: 0});
    });

    it('Rule I: never deletes a slip an order references (payment evidence) — it is claimed instead and not listed again', async () => {
        t.storage.listUnclaimedUploads.mockResolvedValueOnce(['plan-purchases/ws-1/evidence.png', 'plan-purchases/ws-1/orphan.png']);
        t.tenantRepository.findReferencedPlanPurchaseSlips.mockResolvedValueOnce(['plan-purchases/ws-1/evidence.png']);

        const result = await t.orchestrator.execute(NOW);

        expect(t.tenantRepository.findReferencedPlanPurchaseSlips).toHaveBeenCalledWith(['plan-purchases/ws-1/evidence.png', 'plan-purchases/ws-1/orphan.png']);
        expect(t.storage.purgeUnclaimedUploads).toHaveBeenCalledWith(PLATFORM_SLIP_BUCKET, ['plan-purchases/ws-1/orphan.png']);
        expect(t.storage.claimUpload).toHaveBeenCalledWith('plan-purchases/ws-1/evidence.png', PLATFORM_SLIP_BUCKET, NOW);
        expect(result).toEqual({deleted: 1, kept: 1});
    });

    it('works through the backlog in batches until nothing is left', async () => {
        t.storage.listUnclaimedUploads
            .mockResolvedValueOnce(Array.from({length: 100}, (_, i) => `plan-purchases/ws-1/${i}.png`))
            .mockResolvedValueOnce(['plan-purchases/ws-1/last.png'])
            .mockResolvedValueOnce([]);

        const result = await t.orchestrator.execute(NOW);

        expect(t.storage.purgeUnclaimedUploads).toHaveBeenCalledTimes(2);
        expect(result.deleted).toBe(101);
    });

    it('stops after a fixed number of batches so one run cannot loop forever (e.g. a claim that keeps failing)', async () => {
        t.storage.listUnclaimedUploads.mockResolvedValue(['plan-purchases/ws-1/evidence.png']);
        t.tenantRepository.findReferencedPlanPurchaseSlips.mockResolvedValue(['plan-purchases/ws-1/evidence.png']);
        t.storage.claimUpload.mockResolvedValue(false);

        await t.orchestrator.execute(NOW);

        expect(t.storage.listUnclaimedUploads).toHaveBeenCalledTimes(10);
        expect(t.storage.purgeUnclaimedUploads).not.toHaveBeenCalled();
    });

    it('does nothing when there is no stale upload', async () => {
        expect(await t.orchestrator.execute(NOW)).toEqual({deleted: 0, kept: 0});
        expect(t.tenantRepository.findReferencedPlanPurchaseSlips).not.toHaveBeenCalled();
    });
});
