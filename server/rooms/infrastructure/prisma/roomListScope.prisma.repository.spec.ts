import {describe, it, expect} from 'vitest';
import {makeRecordingPrisma, isScopedTo} from '@/server/share/testing/recordingPrisma';
import {RoomPrismaRepository} from './room.prisma.repository';

// T4 Rule B — docs/fix/security/list-scope-and-membership-fallback.md
describe('RoomPrismaRepository.list() workspace scope', () => {
    it('Rule B: scopes every query of list() to filter.workSpaceId', async () => {
        const {client, queries} = makeRecordingPrisma();
        await new RoomPrismaRepository(client as never).list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never);

        expect(queries.length).toBeGreaterThan(0);
        for (const query of queries) {
            expect(isScopedTo(query.args?.where, 'ws-1'), `${query.model}.${query.method}`).toBe(true);
        }
    });
});
