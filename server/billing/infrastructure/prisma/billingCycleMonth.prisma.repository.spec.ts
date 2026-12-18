import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {Prisma, PrismaClient} from '@/server/share/libs/prisma';

// BR-60 — key ของรอบคือ (หอ, เดือน, ปี) ดู docs/fix/business-rules/phase1-br-fixes.md
const PERIOD = {
    startDate: new Date(Date.UTC(2026, 8, 26)),
    endDate: new Date(Date.UTC(2026, 9, 25)),
    dueDate: new Date(Date.UTC(2026, 9, 26)),
};
const row = (id: string) => ({
    id, workSpaceId: 'ws-1', ...PERIOD, cycleMonth: 10, cycleYear: 2026, status: 'DRAFT',
    totalAmount: {toNumber: () => 0}, actorId: 'actor-1', createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
});
const uniqueViolation = () => new Prisma.PrismaClientKnownRequestError('unique', {code: 'P2002', clientVersion: 'test'});

describe('BillingCyclePrismaRepository — one cycle per dorm and month (BR-60)', () => {
    let prisma: PrismaClient;
    let repo: BillingCyclePrismaRepository;

    beforeEach(() => {
        prisma = {billingCycle: {findFirst: vi.fn(), create: vi.fn()}} as unknown as PrismaClient;
        repo = new BillingCyclePrismaRepository(prisma);
    });

    it('BR-60: returns the live cycle of the month without creating one', async () => {
        vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(row('cycle-oct') as never);

        const cycle = await repo.findOrCreateForMonth('ws-1', 10, 2026, PERIOD, 'actor-1');

        expect(cycle.id).toBe('cycle-oct');
        expect(prisma.billingCycle.findFirst).toHaveBeenCalledWith({where: {workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026, deletedAt: null}});
        expect(prisma.billingCycle.create).not.toHaveBeenCalled();
    });

    it('BR-60: creates the month\'s cycle with the given dates when there is none', async () => {
        vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(null);
        vi.mocked(prisma.billingCycle.create).mockResolvedValueOnce(row('cycle-new') as never);

        await repo.findOrCreateForMonth('ws-1', 10, 2026, PERIOD, 'actor-1');

        expect(prisma.billingCycle.create).toHaveBeenCalledWith({
            data: {workSpaceId: 'ws-1', ...PERIOD, cycleMonth: 10, cycleYear: 2026, status: 'DRAFT', totalAmount: 0, actorId: 'actor-1'},
        });
    });

    it('BR-60: when a concurrent request created the month first, uses that cycle instead of failing', async () => {
        vi.mocked(prisma.billingCycle.findFirst)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(row('cycle-winner') as never);
        vi.mocked(prisma.billingCycle.create).mockRejectedValueOnce(uniqueViolation());

        const cycle = await repo.findOrCreateForMonth('ws-1', 10, 2026, PERIOD, 'actor-1');

        expect(cycle.id).toBe('cycle-winner');
    });

    it('rethrows errors other than a unique violation', async () => {
        vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(null);
        vi.mocked(prisma.billingCycle.create).mockRejectedValueOnce(new Error('db down'));

        await expect(repo.findOrCreateForMonth('ws-1', 10, 2026, PERIOD, 'actor-1')).rejects.toThrow('db down');
    });

    it('BR-60: the previous cycle is the latest live one before the month, of any status', async () => {
        vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(null);

        await repo.findPreviousCycle('ws-1', 1, 2027);

        expect(prisma.billingCycle.findFirst).toHaveBeenCalledWith({
            where: {workSpaceId: 'ws-1', deletedAt: null, OR: [{cycleYear: {lt: 2027}}, {cycleYear: 2027, cycleMonth: {lt: 1}}]},
            orderBy: [{cycleYear: 'desc'}, {cycleMonth: 'desc'}],
        });
    });
});
