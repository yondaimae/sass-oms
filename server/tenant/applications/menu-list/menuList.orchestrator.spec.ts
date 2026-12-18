import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MenuListOrchestrator} from './menuList.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
import {IRolePermissionRepository} from '@/server/tenant/domain/contracts/rolePermission.repository';
import {IMenuRepository} from '@/server/tenant/domain/repositories/menu.repository';
import {MenuAccessService} from '@/server/tenant/domain/services/menuAccess.service';
import {MenuEntity} from '@/server/tenant/domain/entities/menu.entity';

const makeTenantRepo = (): ITenantRepository => ({
    create: vi.fn(),
    updatePlan: vi.fn(),
    findFeatureLimitContextByWorkSpaceId: vi.fn(),
    findPlanById: vi.fn(),
    createPlanOrder: vi.fn(),
    hasOpenPlanPurchase: vi.fn(),
    findPlanPurchaseById: vi.fn(),
    listPlanPurchases: vi.fn(),
    approvePlanPurchase: vi.fn(),
    rejectPlanPurchase: vi.fn(),
    findLatestPlanPurchaseByWorkSpaceId: vi.fn(),
    listPurchasablePlans: vi.fn(),
    findSummaryByWorkSpaceId: vi.fn(),
    findAllowedFeatureKeysByWorkSpaceId: vi.fn(),
    findPlanPurchaseByWorkSpaceId: vi.fn(), cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(), findPlanPurchaseSlipByWorkSpaceId: vi.fn(), listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn(), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(),
});

const makeRolePermissionRepo = (): IRolePermissionRepository => ({
    findFeatureKeysByRoleId: vi.fn(),
});

const makeMenuRepo = (): IMenuRepository => ({
    list: vi.fn(),
});

describe('MenuListOrchestrator', () => {
    let tenantRepository: ITenantRepository;
    let rolePermissionRepository: IRolePermissionRepository;
    let menuRepository: IMenuRepository;
    let orchestrator: MenuListOrchestrator;

    beforeEach(() => {
        tenantRepository = makeTenantRepo();
        rolePermissionRepository = makeRolePermissionRepo();
        menuRepository = makeMenuRepo();
        orchestrator = new MenuListOrchestrator(
            tenantRepository,
            rolePermissionRepository,
            menuRepository,
            new MenuAccessService(),
        );
    });

    it('fetches allowed feature keys, role feature keys, and menus, then builds the visible tree', async () => {
        vi.mocked(tenantRepository.findAllowedFeatureKeysByWorkSpaceId).mockResolvedValueOnce(['dashboard_management']);
        vi.mocked(rolePermissionRepository.findFeatureKeysByRoleId).mockResolvedValueOnce(['dashboard_management']);
        vi.mocked(menuRepository.list).mockResolvedValueOnce([
            MenuEntity.create({
                id: 'menu-1', title: 'Dashboard', url: '/', parentId: null, number: 1,
                icon: 'dashboard', featureKey: 'dashboard_management', deletedAt: null,
            }),
        ]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', roleId: 'role-1'});

        expect(result).toEqual([
            {id: 'menu-1', title: 'Dashboard', url: '/', icon: 'dashboard', newTab: false, number: 1, children: []},
        ]);
        expect(tenantRepository.findAllowedFeatureKeysByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(rolePermissionRepository.findFeatureKeysByRoleId).toHaveBeenCalledWith('role-1');
        expect(menuRepository.list).toHaveBeenCalledTimes(1);
    });

    it('returns an empty tree when the role has no permissions in any allowed feature', async () => {
        vi.mocked(tenantRepository.findAllowedFeatureKeysByWorkSpaceId).mockResolvedValueOnce(['dashboard_management']);
        vi.mocked(rolePermissionRepository.findFeatureKeysByRoleId).mockResolvedValueOnce([]);
        vi.mocked(menuRepository.list).mockResolvedValueOnce([
            MenuEntity.create({
                id: 'menu-1', title: 'Dashboard', url: '/', parentId: null, number: 1,
                icon: 'dashboard', featureKey: 'dashboard_management', deletedAt: null,
            }),
        ]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', roleId: 'role-1'});

        expect(result).toEqual([]);
    });
});
