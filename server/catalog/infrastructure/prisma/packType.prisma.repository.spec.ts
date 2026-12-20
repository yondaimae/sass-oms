import {describe, it, expect} from 'vitest';
import {isScopedTo, makeRecordingPrisma} from '@/server/share/testing/recordingPrisma';
import {PackTypePrismaRepository} from './packType.prisma.repository';

// B3 — ตรวจ query ที่ repository ส่งจริง (ไม่ต่อ DB — ช่วงใช้ภายในไม่เขียน int test ให้ส่วนที่ไม่คำนวณออเดอร์)
const setup = () => {
    const {client, queries} = makeRecordingPrisma();
    return {repo: new PackTypePrismaRepository(client as never), queries};
};

describe('PackTypePrismaRepository', () => {
    it('Rule A: เช็คชื่อซ้ำเฉพาะแถวที่ไม่ถูกลบ ไม่สนตัวพิมพ์ (ชื่อที่ลบแล้วใช้ใหม่ได้)', async () => {
        const {repo, queries} = setup();
        await repo.existsByName('ws-1', 'Bag', 'pk-1');
        expect(queries[0].args?.where).toEqual({workSpaceId: 'ws-1', deletedAt: null, name: {equals: 'Bag', mode: 'insensitive'}, id: {not: 'pk-1'}});
    });

    it('Rule A: ชื่อที่มี _ หรือ % ไม่ชนกับชื่ออื่นที่แค่ตรง pattern', async () => {
        const repo = new PackTypePrismaRepository({packType: {findMany: async () => [{name: 'axb'}, {name: 'a%b'}]}} as never);
        expect(await repo.existsByName('ws-1', 'a_b')).toBe(false);
        expect(await repo.existsByName('ws-1', 'A%B')).toBe(true);
    });

    it('ลบแพ็ก = soft delete (ไม่ลบแถวจริง ไม่แตะสูตร)', async () => {
        const {repo, queries} = setup();
        await repo.softDelete('pk-1', 'ws-1');
        expect(queries.map((q) => `${q.model}.${q.method}`)).toEqual(['packType.updateMany']);
        expect(queries[0].args).toMatchObject({where: {id: 'pk-1', workSpaceId: 'ws-1', deletedAt: null}, data: {deletedAt: expect.any(Date)}});
    });

    it('Rule F: นับเฉพาะแพ็กที่เปิดอยู่และไม่ถูกลบ', async () => {
        const {repo, queries} = setup();
        await repo.countActive('ws-1');
        expect(queries[0]).toMatchObject({model: 'packType', method: 'count', args: {where: {workSpaceId: 'ws-1', isActive: true, deletedAt: null}}});
    });

    // Rule E — ทุก query ผูก workSpaceId ของผู้เรียก
    it.each<[string, (repo: PackTypePrismaRepository) => Promise<unknown>]>([
        ['list', (r) => r.list('ws-1')],
        ['findById', (r) => r.findById('pk-1', 'ws-1')],
        ['existsByName', (r) => r.existsByName('ws-1', 'x')],
        ['maxSortOrder', (r) => r.maxSortOrder('ws-1')],
        ['update', (r) => r.update('pk-1', 'ws-1', {ballCount: 20})],
        ['softDelete', (r) => r.softDelete('pk-1', 'ws-1')],
        ['reorder', (r) => r.reorder('ws-1', [{id: 'pk-1', sortOrder: 1}])],
        ['countActive', (r) => r.countActive('ws-1')],
    ])('Rule E: %s ผูก workSpaceId และอ่าน/แก้เฉพาะแถวที่ไม่ถูกลบ', async (_name, call) => {
        const {repo, queries} = setup();
        await call(repo);
        expect(queries.length).toBeGreaterThan(0);
        for (const query of queries) {
            expect(isScopedTo(query.args?.where, 'ws-1')).toBe(true);
            expect(query.args?.where).toMatchObject({deletedAt: null});
        }
    });
});
