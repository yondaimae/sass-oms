// K13 — flow ข้าม auth + rooms + tenant ด้วย orchestrator จริงและ repository ในหน่วยความจำ
// วางนอก server/ เพราะ ddd-boundaries ห้าม spec ใน domain import ข้าม domain — docs/fix/tenant/k13-renew-over-quota.md
import {describe, expect, it, vi} from 'vitest';
import {AuthorizeOrchestrator} from '@/server/auth/applications/authorize/authorize.orchestrator';
import {IAuthRepository} from '@/server/auth/domain/repositories/auth.repository';
import {IProfileRepository} from '@/server/auth/domain/contracts/profile.repository';
import {IMemberShipRepository} from '@/server/auth/domain/contracts/memberShip.repository';
import {ITenantExpiryRepository} from '@/server/auth/domain/contracts/tenantExpiry.repository';
import {IWorkSpaceRepository as IAuthWorkSpaceRepository} from '@/server/auth/domain/contracts/workSpace.repository';
import {RoomDeleteOrchestrator} from '@/server/rooms/applications/room-delete/roomDelete.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {PlanQuotaFitChecker} from '@/server/tenant/applications/plan-quota-fit/planQuotaFit.checker';
import {TenantPlanQuoteOrchestrator} from '@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator';
import {TenantPlanPurchaseOrchestrator} from '@/server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator';
import {ITenantRepository, PlanLimits} from '@/server/tenant/domain/repositories/tenant.repository';
import {PlanQuotaExceededError} from '@/server/tenant/domain/errors/tenant.error';

const TENANT_ID = 'tenant-trial';
const WORKSPACE_ID = 'ws-trial';
const STARTER = {id: 'Starter', price: 199, billingPeriodDays: 30, isPurchasable: true};
const FREE_TRIAL = {id: 'FreeTrial', price: 0, billingPeriodDays: 14, isPurchasable: false};
const LIMITS: Record<string, PlanLimits> = {
    Starter: {rooms: 20, workspaces: 1, users: 3},
    FreeTrial: {rooms: null, workspaces: 2, users: 3},
};

// ห้องของ trial ที่ยังไม่ถูกลบ — rooms domain ลบ (soft delete), tenant domain นับผ่าน contract เดียวกับ RoomPublicService
const makeRoomStore = (count: number) => {
    const live = new Set(Array.from({length: count}, (_, i) => `room-${i + 1}`));
    const repository = {
        softDelete: vi.fn(async (id: string, workSpaceId: string) => {
            if (workSpaceId !== WORKSPACE_ID || !live.delete(id)) return null;
            return {id} as unknown as RoomEntity;
        }),
        countByTenantId: vi.fn(async (tenantId: string) => (tenantId === TENANT_ID ? live.size : 0)),
    };
    return {live, repository: repository as unknown as IRoomRepository};
};

// trial หมดอายุ — app-wide gate ตอบว่า expired, role OWNER มีสิทธิ์ลบห้อง
const makeAuthorize = () => {
    const authRepository = {getUser: vi.fn().mockResolvedValue({id: 'user-1'})} as unknown as IAuthRepository;
    const profileRepository = {findById: vi.fn().mockResolvedValue({id: 'profile-1'})} as unknown as IProfileRepository;
    const memberShipRepository: IMemberShipRepository = {
        findFirst: vi.fn().mockResolvedValue({workspaceId: WORKSPACE_ID, roleId: 'OWNER'}),
        findByProfileAndWorkspace: vi.fn(),
        hasPermission: vi.fn().mockResolvedValue(true),
        findPermissionFeatureKey: vi.fn(async (permission: string) => (permission.endsWith('_room') ? 'room_management' : null)),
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
    it('K13 Rule C: an expired trial over Starter quota deletes rooms until it fits, then Starter is quoted and an order is issued', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2026-12-11T00:00:00.000Z'));
        try {
            const rooms = makeRoomStore(25);
            const authorize = makeAuthorize();
            const roomDelete = new RoomDeleteOrchestrator(rooms.repository);
            const tenantRepository = makeTenantRepository();
            const quotaFit = new PlanQuotaFitChecker(
                tenantRepository,
                {countByTenantId: vi.fn().mockResolvedValue(1)},
                rooms.repository,
                {countSeatsByTenantId: vi.fn().mockResolvedValue(1)},
            );
            const quote = new TenantPlanQuoteOrchestrator(tenantRepository, quotaFit);
            const purchase = new TenantPlanPurchaseOrchestrator(tenantRepository, quotaFit);
            const buyStarter = {workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, planId: 'Starter'};

            // 25 ห้อง > Starter 20 — ซื้อไม่ได้ และการ์ดบอกว่าต้องลดอะไร
            expect((await quote.execute(buyStarter)).quote).toEqual({
                allowed: false, reason: 'OVER_QUOTA', overages: [{feature: 'rooms', current: 25, limit: 20}],
            });
            await expect(purchase.execute({...buyStarter, actorId: 'profile-1'})).rejects.toBeInstanceOf(PlanQuotaExceededError);

            // trial หมดอายุแล้ว แต่ยังลบห้องได้ (ผ่าน app-wide gate) ทีละห้องจนเหลือ 20
            for (const id of ['room-21', 'room-22', 'room-23', 'room-24', 'room-25']) {
                const {workSpaceId} = await authorize.execute('delete_room');
                await roomDelete.execute(id, workSpaceId);
            }
            expect(rooms.live.size).toBe(20);

            // เท่ากับโควตาพอดี = ผ่าน — ซื้อ Starter ได้ (trial ไม่มีวันที่จ่ายไว้ = NEW ราคาเต็ม)
            expect((await quote.execute(buyStarter)).quote).toMatchObject({allowed: true, kind: 'NEW', amountDue: 199});
            await expect(purchase.execute({...buyStarter, actorId: 'profile-1'})).resolves.toEqual({id: 'order-1', tenantId: TENANT_ID, orderNo: 'PO-1'});
            expect(tenantRepository.createPlanOrder).toHaveBeenCalledWith(WORKSPACE_ID, expect.objectContaining({planId: 'Starter', kind: 'NEW', amount: 199}), expect.any(Date));
        } finally {
            vi.useRealTimers();
        }
    });
});
