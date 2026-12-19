import {describe, it, expect, vi} from 'vitest';
import {PlanQuotaFitChecker} from './planQuotaFit.checker';

// S2a — ตัด quota ห้องออกจาก platform (การตัดสินข้อ 1 ของเจ้าของ) เหลือ workspace + ผู้ใช้
const makeDeps = (limits: { workspaces: number | null; users: number | null }) => ({
    tenantRepository: {findPlanLimitsForTenant: vi.fn().mockResolvedValue(limits)},
    workSpaceRepository: {countByTenantId: vi.fn().mockResolvedValue(2)},
    seatUsage: {countSeatsByTenantId: vi.fn().mockResolvedValue(4)},
});

const build = (deps: ReturnType<typeof makeDeps>) =>
    new PlanQuotaFitChecker(deps.tenantRepository, deps.workSpaceRepository, deps.seatUsage);

describe('PlanQuotaFitChecker', () => {
    it('Rule D: limit ผู้ใช้และ workspace ของแผนยังบังคับใช้ หลังตัด limit ห้องออก', async () => {
        const deps = makeDeps({workspaces: 1, users: 3});

        const overages = await build(deps).findOverages('tenant-1', 'Basic');

        expect(deps.tenantRepository.findPlanLimitsForTenant).toHaveBeenCalledWith('tenant-1', 'Basic');
        expect(deps.workSpaceRepository.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(deps.seatUsage.countSeatsByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(overages).toEqual([
            {feature: 'workspaces', current: 2, limit: 1},
            {feature: 'users', current: 4, limit: 3},
        ]);
    });

    it('Rule D: ไม่มีการนับห้อง — checker รับ dependency แค่ tenant, workspace และที่นั่ง', () => {
        expect(PlanQuotaFitChecker.length).toBe(3);
    });

    it('BR-37: usage within the plan quota fits', async () => {
        const deps = makeDeps({workspaces: 2, users: 4});

        expect(await build(deps).findOverages('tenant-1', 'Growth')).toEqual([]);
    });

    it('skips counting entirely when the target plan is unlimited on every quota', async () => {
        const deps = makeDeps({workspaces: null, users: null});

        expect(await build(deps).findOverages('tenant-1', 'Starter')).toEqual([]);
        expect(deps.workSpaceRepository.countByTenantId).not.toHaveBeenCalled();
        expect(deps.seatUsage.countSeatsByTenantId).not.toHaveBeenCalled();
    });
});
