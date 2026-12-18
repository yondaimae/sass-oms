import {describe, it, expect} from 'vitest';
import {makeRecordingPrisma, isScopedTo} from '@/server/share/testing/recordingPrisma';
import {AdjustmentPrismaRepository} from './adjustment.prisma.repository';
import {SpecialChargePrismaRepository} from './specialCharge.prisma.repository';
import {RoomSubscriptionPrismaRepository} from './roomSubscription.prisma.repository';
import {UtilitySettingPrismaRepository} from './utilitySetting.prisma.repository';
import {CommonExpensePrismaRepository} from './commonExpense.prisma.repository';
import {BillingConfigPrismaRepository} from './billingConfig.prisma.repository';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {SlipPrismaRepository} from './slip.prisma.repository';
import {PaymentMethodPrismaRepository} from './paymentMethod.prisma.repository';

// T4 Rule B — ทุก query ที่ list() ยิง (รวม subquery หา referencedIds) ต้องกรองด้วย workspace ของผู้เรียก
// ดู docs/fix/security/list-scope-and-membership-fallback.md
type ListRepo = { list(request: never, roomIds: never): Promise<unknown> };
const repositories: [string, (client: never) => ListRepo][] = [
    ['adjustment', (c) => new AdjustmentPrismaRepository(c)],
    ['specialCharge', (c) => new SpecialChargePrismaRepository(c)],
    ['roomSubscription', (c) => new RoomSubscriptionPrismaRepository(c)],
    ['utilitySetting', (c) => new UtilitySettingPrismaRepository(c)],
    ['commonExpense', (c) => new CommonExpensePrismaRepository(c)],
    ['billingConfig', (c) => new BillingConfigPrismaRepository(c)],
    ['billingCycle', (c) => new BillingCyclePrismaRepository(c)],
    ['invoice', (c) => new InvoicePrismaRepository(c)],
    ['slip', (c) => new SlipPrismaRepository(c)],
    ['paymentMethod', (c) => new PaymentMethodPrismaRepository(c)],
];

describe('billing repository list() workspace scope', () => {
    it.each(repositories)('Rule B: %s scopes every query of list() to filter.workSpaceId', async (_name, make) => {
        const {client, queries} = makeRecordingPrisma();
        await make(client as never).list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never, ['room-1'] as never);

        const reads = queries.filter((q) => ['findMany', 'count', 'findFirst', 'aggregate', 'groupBy'].includes(q.method));
        expect(reads.length).toBeGreaterThan(0);
        for (const query of reads) {
            expect(isScopedTo(query.args?.where, 'ws-1'), `${query.model}.${query.method}`).toBe(true);
        }
    });
});

// phase 5b — รายการต่อห้องกรองด้วย id ห้องที่ live (จาก RoomPublicService) ไม่ join room
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
describe('billing per-room lists without joining rooms', () => {
    it.each(repositories.slice(0, 3))('Rule E: %s filters by the live room ids and never joins rooms', async (_name, make) => {
        const {client, queries} = makeRecordingPrisma();
        await make(client as never).list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never, ['room-1', 'room-2'] as never);

        const pageQuery = queries.find((q) => q.method === 'count')!;
        expect((pageQuery.args?.where as Record<string, unknown>).roomId).toEqual({in: ['room-1', 'room-2']});
        for (const query of queries) {
            expect(JSON.stringify(query.args?.where ?? {}), `${query.model}.${query.method}`).not.toContain('"room"');
        }
    });

    it.each(repositories.slice(0, 3))('Rule E: %s keeps a room filter only when that room is live', async (_name, make) => {
        const {client, queries} = makeRecordingPrisma();
        await make(client as never).list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1', roomId: 'room-gone'}} as never, ['room-1'] as never);

        const pageQuery = queries.find((q) => q.method === 'count')!;
        expect((pageQuery.args?.where as Record<string, unknown>).roomId).toEqual({in: []});
    });
});

