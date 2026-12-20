import {describe, it, expect} from 'vitest';
import {isScopedTo, makeRecordingPrisma} from '@/server/share/testing/recordingPrisma';
import {ProductPrismaRepository} from './product.prisma.repository';

// B2 — ตรวจ query ที่ repository ส่งจริง (ไม่ต่อ DB — ช่วงใช้ภายในไม่เขียน int test ให้ส่วนที่ไม่คำนวณออเดอร์)
// ตัวพิมพ์เล็ก/ใหญ่ซ้ำ + partial unique index ตรวจด้วยมือ (docs/feature/bakery/B2-products-attributes.md มติข้อ 7)
const setup = () => {
    const {client, queries} = makeRecordingPrisma();
    return {repo: new ProductPrismaRepository(client as never), queries};
};

describe('ProductPrismaRepository', () => {
    it('Rule B: ลบแป้ง = soft delete ทั้งแป้งและไส้ของแป้งนั้น (updateMany ในธุรกรรมเดียว ไม่ลบแถวจริง)', async () => {
        const {repo, queries} = setup();
        await repo.softDeleteWithAttributes('p-1', 'ws-1');

        const writes = queries.filter((q) => !['findMany', 'findFirst', 'count', 'aggregate'].includes(q.method));
        expect(writes.map((q) => `${q.model}.${q.method}`)).toEqual(['product.updateMany', 'productAttribute.updateMany']);
        expect(writes[0].args).toMatchObject({where: {id: 'p-1', workSpaceId: 'ws-1', deletedAt: null}, data: {deletedAt: expect.any(Date)}});
        expect(writes[1].args).toMatchObject({where: {productId: 'p-1', workSpaceId: 'ws-1', deletedAt: null}, data: {deletedAt: expect.any(Date)}});
        expect(queries.some((q) => q.method === 'delete' || q.method === 'deleteMany')).toBe(false);
    });

    it('Rule B: แป้งที่ถูกลบไม่อยู่ในรายการ (และไส้ที่ถูกลบก็ไม่อยู่)', async () => {
        const {repo, queries} = setup();
        await repo.list('ws-1');
        const [query] = queries;
        expect(query.args).toMatchObject({
            where: {workSpaceId: 'ws-1', deletedAt: null},
            include: {attributes: {where: {deletedAt: null}}},
        });
    });

    it('Rule A: เช็คชื่อซ้ำเฉพาะแถวที่ไม่ถูกลบ และไม่สนตัวพิมพ์ (ชื่อที่ลบแล้วใช้ใหม่ได้)', async () => {
        const {repo, queries} = setup();
        await repo.existsByName('ws-1', 'Dark', 'p-1');
        await repo.existsAttributeByName('p-1', 'ws-1', 'ไส้', 'Dark', 'a-1');
        expect(queries[0].args?.where).toEqual({
            workSpaceId: 'ws-1', deletedAt: null, name: {equals: 'Dark', mode: 'insensitive'}, id: {not: 'p-1'},
        });
        expect(queries[1].args?.where).toEqual({
            productId: 'p-1', workSpaceId: 'ws-1', groupName: 'ไส้', deletedAt: null, name: {equals: 'Dark', mode: 'insensitive'}, id: {not: 'a-1'},
        });
    });

    // review N1 — mode:'insensitive' อาจกลายเป็น ILIKE ที่ถือ _ และ % เป็น wildcard: แถวที่ DB คืนมาต้องเทียบชื่อตรงตัวอีกชั้น (ไม่สนตัวพิมพ์)
    // ให้ตรงกับ partial unique index lower(name)
    it.each([
        ['product', (r: ProductPrismaRepository, name: string) => r.existsByName('ws-1', name)],
        ['productAttribute', (r: ProductPrismaRepository, name: string) => r.existsAttributeByName('p-1', 'ws-1', 'ไส้', name)],
    ] as const)('Rule A: %s — ชื่อที่มี _ หรือ % ไม่ชนกับชื่ออื่นที่แค่ตรง pattern', async (model, call) => {
        const client = {[model]: {findMany: async () => [{name: 'axb'}, {name: 'a%b'}]}};
        const repo = new ProductPrismaRepository(client as never);
        expect(await call(repo, 'a_b')).toBe(false);
        expect(await call(repo, 'A%B')).toBe(true);
    });

    it('Rule E: แป้งที่ปิดอยู่อย่างเดียว ไม่นับ (นับเฉพาะเปิดอยู่และไม่ถูกลบ)', async () => {
        const {repo, queries} = setup();
        await repo.countActive('ws-1');
        expect(queries[0]).toMatchObject({model: 'product', method: 'count', args: {where: {workSpaceId: 'ws-1', isActive: true, deletedAt: null}}});
    });

    // B3 Rule D (ส่งต่อ B2 L1) — ไส้ที่ไม่ถูกลบแต่ค้างใต้แป้งที่ถูกลบ (แข่งเพิ่มไส้/ลบแป้ง) ต้องไม่ถูกนับว่ามีอยู่
    it('Rule D: ไส้ของแป้งที่ถูกลบไม่ถูกนับว่ามีอยู่ (L1)', async () => {
        const {repo, queries} = setup();
        await repo.findAttributeById('a-1', 'ws-1');
        await repo.listAttributes('p-1', 'ws-1');
        await repo.updateAttribute('a-1', 'ws-1', {isActive: false});
        await repo.softDeleteAttribute('a-1', 'ws-1');
        const attributeQueries = queries.filter((q) => q.model === 'productAttribute');
        expect(attributeQueries.length).toBeGreaterThanOrEqual(4);
        for (const query of attributeQueries) {
            expect(query.args?.where).toMatchObject({deletedAt: null, product: {deletedAt: null}});
        }
    });

    // Rule D — ทุก query ของทุก method ผูก workSpaceId ของผู้เรียก (แก้/ลบ/อ่านของร้านอื่นไม่ได้)
    const calls: [string, (repo: ProductPrismaRepository) => Promise<unknown>][] = [
        ['list', (r) => r.list('ws-1')],
        ['findById', (r) => r.findById('p-1', 'ws-1')],
        ['existsByName', (r) => r.existsByName('ws-1', 'x')],
        ['maxSortOrder', (r) => r.maxSortOrder('ws-1')],
        ['update', (r) => r.update('p-1', 'ws-1', {name: 'x'})],
        ['softDeleteWithAttributes', (r) => r.softDeleteWithAttributes('p-1', 'ws-1')],
        ['reorder', (r) => r.reorder('ws-1', [{id: 'p-1', sortOrder: 1}, {id: 'p-2', sortOrder: 0}])],
        ['countActive', (r) => r.countActive('ws-1')],
        ['findAttributeById', (r) => r.findAttributeById('a-1', 'ws-1')],
        ['listAttributes', (r) => r.listAttributes('p-1', 'ws-1')],
        ['existsAttributeByName', (r) => r.existsAttributeByName('p-1', 'ws-1', 'ไส้', 'x')],
        ['maxAttributeSortOrder', (r) => r.maxAttributeSortOrder('p-1', 'ws-1')],
        ['updateAttribute', (r) => r.updateAttribute('a-1', 'ws-1', {isActive: false})],
        ['softDeleteAttribute', (r) => r.softDeleteAttribute('a-1', 'ws-1')],
        ['reorderAttributes', (r) => r.reorderAttributes('ws-1', [{id: 'a-1', sortOrder: 1}])],
    ];

    it.each(calls)('Rule D: %s ผูกทุก query กับ workSpaceId ของผู้เรียก', async (_name, call) => {
        const {repo, queries} = setup();
        await call(repo);
        expect(queries.length).toBeGreaterThan(0);
        for (const query of queries) {
            expect(isScopedTo(query.args?.where, 'ws-1'), `${query.model}.${query.method}`).toBe(true);
        }
    });

    it('Rule D: แก้แป้งของร้านอื่น = ไม่พบ (updateMany ได้ 0 แถว → null ไม่อ่านแถวนั้นต่อ)', async () => {
        const {repo, queries} = setup();
        await expect(repo.update('p-other', 'ws-1', {isActive: false})).resolves.toBeNull();
        await expect(repo.softDeleteWithAttributes('p-other', 'ws-1')).resolves.toBe(false);
        await expect(repo.softDeleteAttribute('a-other', 'ws-1')).resolves.toBe(false);
        expect(queries.filter((q) => q.method === 'update' || q.method === 'findUnique')).toEqual([]);
    });
});
