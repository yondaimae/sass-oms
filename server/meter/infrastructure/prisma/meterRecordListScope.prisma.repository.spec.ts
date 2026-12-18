import {describe, it, expect} from 'vitest';
import {makeRecordingPrisma, isScopedTo} from '@/server/share/testing/recordingPrisma';
import {MeterRecordPrismaRepository} from './meterRecord.prisma.repository';

// T4 Rule B — docs/fix/security/list-scope-and-membership-fallback.md
// phase 4 — scope ด้วย MeterReading.workSpaceId ของตัวเอง ไม่ join room (docs/fix/architecture/phase4-meter-boundary.md)
describe('MeterRecordPrismaRepository.list() workspace scope', () => {
    it('Rule A: scopes list() by MeterReading.workSpaceId and the live room ids', async () => {
        const {client, queries} = makeRecordingPrisma();
        await new MeterRecordPrismaRepository(client as never)
            .list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}} as never, ['room-1']);

        expect(queries.length).toBeGreaterThan(0);
        for (const query of queries) {
            const where = query.args?.where as Record<string, unknown>;
            expect(isScopedTo(where, 'ws-1'), `${query.model}.${query.method}`).toBe(true);
            expect(where.workSpaceId).toBe('ws-1');
            expect(where.roomId).toEqual({in: ['room-1']});
            expect(JSON.stringify(where)).not.toContain('"room"');
        }
    });

    it('Rule B: keeps a roomId filter only when that room is live', async () => {
        const {client, queries} = makeRecordingPrisma();
        await new MeterRecordPrismaRepository(client as never)
            .list({skip: 0, take: 10, filter: {workSpaceId: 'ws-1', roomId: 'room-deleted'}} as never, ['room-1']);

        expect((queries[0].args?.where as Record<string, unknown>).roomId).toEqual({in: []});
    });

    // billing ส่ง roomId ที่ client ส่งมา (invoicePreview/invoiceRegenerate) — ต้องไม่อ่านมิเตอร์ของ workspace อื่นแม้รู้ id ห้อง
    it('Rule C: scopes findByCycle() by the caller workspace, not only by room ids', async () => {
        const {client, queries} = makeRecordingPrisma();
        await new MeterRecordPrismaRepository(client as never).findByCycle('ws-1', ['room-other-tenant'], 7, 2026);

        expect(queries).toHaveLength(1);
        const where = queries[0].args?.where as Record<string, unknown>;
        expect(where.workSpaceId).toBe('ws-1');
        expect(where.roomId).toEqual({in: ['room-other-tenant']});
    });
});
