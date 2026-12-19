import {describe, it, expect} from 'vitest';
import {makeRecordingPrisma, isScopedTo} from '@/server/share/testing/recordingPrisma';
import {PaymentMethodPrismaRepository} from './paymentMethod.prisma.repository';

// T4 Rule B (S2a: เหลือ paymentMethod — Rule E รายการต่อห้องลบไปพร้อม repo ของหอ) — ทุก query ที่ list() ยิง (รวม subquery หา referencedIds) ต้องกรองด้วย workspace ของผู้เรียก
// ดู docs/fix/security/list-scope-and-membership-fallback.md
type ListRepo = { list(request: never): Promise<unknown> };
const repositories: [string, (client: never) => ListRepo][] = [
    ['paymentMethod', (c) => new PaymentMethodPrismaRepository(c)],
];

describe('billing repository list() workspace scope', () => {
    it.each(repositories)('Rule B: %s scopes every query of list() to filter.workSpaceId', async (_name, make) => {
        const {client, queries} = makeRecordingPrisma();
        await make(client as never).list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never);

        const reads = queries.filter((q) => ['findMany', 'count', 'findFirst', 'aggregate', 'groupBy'].includes(q.method));
        expect(reads.length).toBeGreaterThan(0);
        for (const query of reads) {
            expect(isScopedTo(query.args?.where, 'ws-1'), `${query.model}.${query.method}`).toBe(true);
        }
    });
});
