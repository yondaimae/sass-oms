// K13 — flow ข้าม auth + tenant + users ด้วย orchestrator จริงและ repository ในหน่วยความจำ
// วางนอก server/ เพราะ ddd-boundaries ห้าม spec ใน domain import ข้าม domain — docs/fix/tenant/k13-renew-over-quota.md
// S2a — โควตาห้องถูกลบ (docs/feature/bakery/S2a-remove-dorm-business-code.md): flow เดิมที่ลบห้องเขียนใหม่บนการลบหอ (workspace) และผู้ใช้
import {describe, expect, it, vi} from 'vitest';
import {AuthorizeOrchestrator} from '@/server/auth/applications/authorize/authorize.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IProfileRepository} from '@/server/auth/domain/contracts/profile.repository';
import {IMemberShipRepository as IAuthMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {ITenantExpiryRepository} from '@/server/auth/domain/contracts/tenantExpiry.repository';
import {IWorkSpaceRepository as IAuthWorkSpaceRepository} from '@/server/auth/domain/contracts/workSpace.repository';
import {WorkSpaceDeleteOrchestrator} from '@/server/tenant/applications/workspace-delete/workSpaceDelete.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {IMembershipRepository as ITenantMembershipContract} from '@/server/tenant/domain/contracts/membership.repository';
import {UserRemoveOrchestrator} from '@/server/users/applications/user-remove/userRemove.orchestrator';
import {IMemberShipRepository} from '@/server/users/domain/repositories/memberShip.repository';
import {PlanQuotaFitChecker} from '@/server/tenant/applications/plan-quota-fit/planQuotaFit.checker';
import {TenantPlanQuoteOrchestrator} from '@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator';
import {TenantPlanPurchaseOrchestrator} from '@/server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator';
import {ITenantRepository, PlanLimits} from '@/server/tenant/domain/repositories/tenant.repository';
import {PlanQuotaExceededError} from '@/server/tenant/domain/errors/tenant.error';

const TENANT_ID = 'tenant-trial';
const WORKSPACE_ID = 'ws-trial';
const SECOND_WORKSPACE_ID = 'ws-trial-2';
const OWNER_PROFILE_ID = 'profile-1';
const STARTER = {id: 'Starter', price: 199, billingPeriodDays: 30, isPurchasable: true};
const FREE_TRIAL = {id: 'FreeTrial', price: 0, billingPeriodDays: 14, isPurchasable: false};
const LIMITS: Record<string, PlanLimits> = {
    Starter: {workspaces: 1, users: 3},
    FreeTrial: {workspaces: 2, users: null},
};

// หอของ trial — tenant domain ลบ (soft delete) และนับเอง (workspace อยู่ domain เดียวกับ tenant)
const makeWorkSpaceStore = () => {
    const live = new Set([WORKSPACE_ID, SECOND_WORKSPACE_ID]);
    const repository = {
        findById: vi.fn(async (id: string) => (live.has(id) ? {id, tenantId: TENANT_ID} : null)),
        softDelete: vi.fn(async (id: string) => { live.delete(id); }),
        countByTenantId: vi.fn(async (tenantId: string) => (tenantId === TENANT_ID ? live.size : 0)),
    };
    return {live, repository: repository as unknown as IWorkSpaceRepository & Pick<IWorkSpaceRepository, 'countByTenantId'>};
};

// สมาชิกของ trial: เจ้าของ 1 + OPERATOR 4 = 5 ที่นั่ง — users domain ลบ, tenant นับผ่าน contract เดียวกับ ProfilePublicService
const makeMemberStore = () => {
    const members = new Map<string, { id: string; profileId: string; roleId: string; workSpaceId: string }>([
        ['m-owner', {id: 'm-owner', profileId: OWNER_PROFILE_ID, roleId: 'OWNER', workSpaceId: WORKSPACE_ID}],
        ...['m-2', 'm-3', 'm-4', 'm-5'].map((id, i) =>
            [id, {id, profileId: `profile-${i + 2}`, roleId: 'OPERATOR', workSpaceId: WORKSPACE_ID}] as const),
    ]);
    const users = {
        findById: vi.fn(async (id: string, workSpaceId: string) => {
            const m = members.get(id);
            return m && m.workSpaceId === workSpaceId ? m : null;
        }),
        countOwnersByWorkSpaceId: vi.fn(async () => 1),
        softDelete: vi.fn(async (id: string) => { members.delete(id); }),
    } as unknown as IMemberShipRepository;
    const tenantContract = {softDeleteMembershipsOfWorkspace: vi.fn()} as unknown as ITenantMembershipContract;
    const seatUsage = {
        countSeatsByTenantId: vi.fn(async (tenantId: string) =>
            (tenantId === TENANT_ID ? new Set([...members.values()].map((m) => m.profileId)).size : 0)),
    };
    return {members, users, tenantContract, seatUsage};
};

// trial หมดอายุ — app-wide gate ตอบว่า expired, role OWNER มีสิทธิ์ลบหอและผู้ใช้
const makeAuthorize = () => {
    const authRepository = {getUser: vi.fn().mockResolvedValue({id: 'user-1'})} as unknown as IAuthRepository;
    const profileRepository = {findById: vi.fn().mockResolvedValue({id: OWNER_PROFILE_ID})} as unknown as IProfileRepository;
    const memberShipRepository: IAuthMemberShipRepository = {
        findFirst: vi.fn().mockResolvedValue({workspaceId: WORKSPACE_ID, roleId: 'OWNER'}),
        findByProfileAndWorkspace: vi.fn(),
        hasPermission: vi.fn().mockResolvedValue(true),
        findPermissionFeatureKey: vi.fn(async (permission: string) =>
            permission.endsWith('_workspace') ? 'workspace_management' : permission.endsWith('_user') ? 'user_management' : null),
    };
    const tenantExpiryRepository: ITenantExpiryRepository = {checkExpired: vi.fn().mockResolvedValue({expired: true})};
    const workSpaceRepository = {findTenantIdByWorkSpaceId: vi.fn().mockResolvedValue(TENANT_ID)} as unknown as IAuthWorkSpaceRepository;
    return new AuthorizeOrchestrator(authRepository, profileRepository, memberShipRepository, tenantExpiryRepository, workSpaceRepository);
};

const makeTenantRepository = () => ({
    findPlanById: vi.fn(async (id: string) => (id === STARTER.id ? STARTER : id === FREE_TRIAL.id ? FREE_TRIAL : null)),
    findSummaryByWorkSpaceId: vi.fn(async () => ({
        planId: 'FreeTrial', planName: 'Free Trial', status: 'TRIALING' as const,
        trialEndsAt: new Date('2026-11-01T00:00:00.000Z'), currentPeriodEnd: null,
    })),
    findPlanLimitsForTenant: vi.fn(async (_tenantId: string, planId: string) => LIMITS[planId]),
    hasOpenPlanPurchase: vi.fn().mockResolvedValue(false),
    createPlanOrder: vi.fn().mockResolvedValue({id: 'order-1', tenantId: TENANT_ID, orderNo: 'PO-1'}),
}) as unknown as ITenantRepository & { createPlanOrder: ReturnType<typeof vi.fn> };

describe('K13 flow: an expired trial over Starter quota gets back within quota', () => {
    it('K13 Rule C: an expired trial over Starter quota deletes a workspace and members until it fits, then Starter is quoted and an order is issued', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-12-11T00:00:00.000Z'));
        try {
            const workSpaces = makeWorkSpaceStore();
            const members = makeMemberStore();
            const authorize = makeAuthorize();
            const workSpaceDelete = new WorkSpaceDeleteOrchestrator(workSpaces.repository, members.tenantContract);
            const userRemove = new UserRemoveOrchestrator(members.users);
            const tenantRepository = makeTenantRepository();
            const quotaFit = new PlanQuotaFitChecker(tenantRepository, workSpaces.repository, members.seatUsage);
            const quote = new TenantPlanQuoteOrchestrator(tenantRepository, quotaFit);
            const purchase = new TenantPlanPurchaseOrchestrator(tenantRepository, quotaFit);
            const buyStarter = {workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, planId: 'Starter'};

            // 2 หอ > Starter 1 และ 5 ที่นั่ง > Starter 3 — ซื้อไม่ได้ และการ์ดบอกว่าต้องลดอะไร
            expect((await quote.execute(buyStarter)).quote).toEqual({
                allowed: false, reason: 'OVER_QUOTA', overages: [
                    {feature: 'workspaces', current: 2, limit: 1},
                    {feature: 'users', current: 5, limit: 3},
                ],
            });
            await expect(purchase.execute({...buyStarter, actorId: OWNER_PROFILE_ID})).rejects.toBeInstanceOf(PlanQuotaExceededError);

            // trial หมดอายุแล้ว แต่ยังลบหอและผู้ใช้ได้ (ผ่าน app-wide gate)
            const workspaceCtx = await authorize.execute('delete_workspace');
            await workSpaceDelete.execute({id: SECOND_WORKSPACE_ID, workSpaceId: workspaceCtx.workSpaceId});
            for (const membershipId of ['m-4', 'm-5']) {
                const ctx = await authorize.execute('delete_user');
                await userRemove.execute({membershipId, workSpaceId: ctx.workSpaceId, actorProfileId: OWNER_PROFILE_ID});
            }
            expect(workSpaces.live.size).toBe(1);
            expect(members.members.size).toBe(3);

            // เท่ากับโควตาพอดี = ผ่าน — ซื้อ Starter ได้ (trial ไม่มีวันที่จ่ายไว้ = NEW ราคาเต็ม)
            expect((await quote.execute(buyStarter)).quote).toMatchObject({allowed: true, kind: 'NEW', amountDue: 199});
            await expect(purchase.execute({...buyStarter, actorId: OWNER_PROFILE_ID})).resolves.toEqual({id: 'order-1', tenantId: TENANT_ID, orderNo: 'PO-1'});
            expect(tenantRepository.createPlanOrder).toHaveBeenCalledWith(WORKSPACE_ID, expect.objectContaining({planId: 'Starter', kind: 'NEW', amount: 199}), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });
});
