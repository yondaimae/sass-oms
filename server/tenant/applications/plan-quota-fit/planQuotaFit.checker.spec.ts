import {describe, it, expect, vi} from 'vitest';
import {PlanQuotaFitChecker} from './planQuotaFit.checker';

const makeDeps = (limits: { rooms: number | null; workspaces: number | null; users: number | null }) => ({
    tenantRepository: {findPlanLimitsForTenant: vi.fn().mockResolvedValue(limits)},
    workSpaceRepository: {countByTenantId: vi.fn().mockResolvedValue(2)},
    roomUsage: {countByTenantId: vi.fn().mockResolvedValue(18)},
    seatUsage: {countSeatsByTenantId: vi.fn().mockResolvedValue(3)},
});

const build = (deps: ReturnType<typeof makeDeps>) =>
    new PlanQuotaFitChecker(deps.tenantRepository, deps.workSpaceRepository, deps.roomUsage, deps.seatUsage);

describe('PlanQuotaFitChecker', () => {
    it('BR-37: counts rooms, dorms and seats across the whole tenant and compares them with the target plan quota', async () => {
        const deps = makeDeps({rooms: 10, workspaces: 1, users: 3});

        const overages = await build(deps).findOverages('tenant-1', 'Basic');

        expect(deps.tenantRepository.findPlanLimitsForTenant).toHaveBeenCalledWith('tenant-1', 'Basic');
        expect(deps.roomUsage.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(deps.workSpaceRepository.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(deps.seatUsage.countSeatsByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(overages).toEqual([
            {feature: 'rooms', current: 18, limit: 10},
            {feature: 'workspaces', current: 2, limit: 1},
        ]);
    });

    it('skips counting entirely when the target plan is unlimited on every quota', async () => {
        const deps = makeDeps({rooms: null, workspaces: null, users: null});

        expect(await build(deps).findOverages('tenant-1', 'Starter')).toEqual([]);
        expect(deps.roomUsage.countByTenantId).not.toHaveBeenCalled();
        expect(deps.seatUsage.countSeatsByTenantId).not.toHaveBeenCalled();
    });
});
