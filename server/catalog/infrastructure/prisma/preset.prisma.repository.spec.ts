import {describe, it, expect, vi} from 'vitest';
import {isScopedTo, makeRecordingPrisma} from '@/server/share/testing/recordingPrisma';
import {PresetPrismaRepository} from './preset.prisma.repository';
import {PresetEntity} from '@/server/catalog/domain/entities/preset.entity';
import {Prisma} from '@/server/share/libs/prisma';
import {PresetDuplicateItemError, PresetNameExistError} from '@/server/catalog/domain/errors/catalog.error';

// B3 — ตรวจ query ที่ repository ส่งจริง (ไม่ต่อ DB)
const setup = () => {
    const {client, queries} = makeRecordingPrisma();
    return {repo: new PresetPrismaRepository(client as never), queries};
};
const items = [
    {productId: 'kati', productAttributeId: 'dark', ballCount: 5, sortOrder: 0},
    {productId: 'kati', productAttributeId: 'white', ballCount: 5, sortOrder: 1},
];

// client ที่ updateMany เจอแถว (count 1) — ทุก query บันทึกลำดับไว้
const foundClient = (count: number) => {
    const calls: string[] = [];
    const record = (name: string, result: unknown = null) => vi.fn(async (args: unknown) => {
        calls.push(name);
        record.args.set(name, args);
        return result;
    });
    record.args = new Map<string, unknown>();
    const client: Record<string, unknown> = {
        preset: {updateMany: record('preset.updateMany', {count}), findFirst: record('preset.findFirst')},
        presetItem: {deleteMany: record('presetItem.deleteMany', {count: 1}), createMany: record('presetItem.createMany', {count: 2})},
    };
    client.$transaction = async (fn: (tx: unknown) => unknown) => {
        calls.push('$transaction');
        return fn(client);
    };
    return {client, calls, args: record.args};
};

describe('PresetPrismaRepository', () => {
    it('แก้สูตร = แทนรายการทั้งชุด (ลบชุดเดิม + เขียนชุดใหม่) ในธุรกรรมเดียว', async () => {
        const {client, calls, args} = foundClient(1);
        await new PresetPrismaRepository(client as never).update('ps-1', 'ws-1', {name: 'x', packTypeId: 'pk-2', items});
        expect(calls.slice(0, 4)).toEqual(['$transaction', 'preset.updateMany', 'presetItem.deleteMany', 'presetItem.createMany']);
        expect(args.get('preset.updateMany')).toMatchObject({where: {id: 'ps-1', workSpaceId: 'ws-1', deletedAt: null}, data: {name: 'x', packTypeId: 'pk-2'}});
        expect(args.get('presetItem.deleteMany')).toEqual({where: {presetId: 'ps-1', workSpaceId: 'ws-1'}});
        expect((args.get('presetItem.createMany') as { data: unknown[] }).data).toEqual(
            items.map((item) => ({...item, presetId: 'ps-1', workSpaceId: 'ws-1'})));
    });

    it('Rule E: แก้สูตรของร้านอื่น/ที่ถูกลบ → ไม่แตะรายการเลย (ไม่เขียนรายการของร้านนี้ใต้สูตรคนอื่น)', async () => {
        const {client, calls} = foundClient(0);
        expect(await new PresetPrismaRepository(client as never).update('other', 'ws-1', {items})).toBeNull();
        expect(calls).toEqual(['$transaction', 'preset.updateMany']);
    });

    it('เปิด/ปิดอย่างเดียว ไม่ลบ/เขียนรายการ', async () => {
        const {client, calls} = foundClient(1);
        await new PresetPrismaRepository(client as never).update('ps-1', 'ws-1', {isActive: false});
        expect(calls).not.toContain('presetItem.deleteMany');
        expect(calls).not.toContain('presetItem.createMany');
    });

    it('สร้างสูตร + รายการในคำสั่งเดียว · ทุกแถวผูก workSpaceId ของร้าน', async () => {
        const {repo, queries} = setup();
        await repo.create(PresetEntity.create({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', isActive: true, sortOrder: 0, items}))
            .catch(() => undefined); // recording client คืน null — ดูแค่ query ที่ส่ง
        const [query] = queries;
        expect(query).toMatchObject({model: 'preset', method: 'create'});
        const data = (query.args as unknown as { data: { workSpaceId: string; items: { createMany: { data: { workSpaceId: string }[] } } } }).data;
        expect(data.workSpaceId).toBe('ws-1');
        expect(data.items.createMany.data.every((row) => row.workSpaceId === 'ws-1')).toBe(true);
    });

    it('รายการสูตรอ่านชื่อแป้ง/ไส้/แพ็กจาก relation (แม้ถูกลบแล้ว — ใช้แสดงเหตุผล "ต้องแก้")', async () => {
        const {repo, queries} = setup();
        await repo.list('ws-1');
        expect(queries[0].args).toMatchObject({
            where: {workSpaceId: 'ws-1', deletedAt: null},
            include: {packType: {select: {name: true}}, items: {include: {product: {select: {name: true}}, productAttribute: {select: {name: true}}}}},
        });
    });

    it('ลบสูตร = soft delete', async () => {
        const {repo, queries} = setup();
        await repo.softDelete('ps-1', 'ws-1');
        expect(queries.map((q) => `${q.model}.${q.method}`)).toEqual(['preset.updateMany']);
    });

    it.each<[string, (repo: PresetPrismaRepository) => Promise<unknown>]>([
        ['list', (r) => r.list('ws-1')],
        ['findById', (r) => r.findById('ps-1', 'ws-1')],
        ['existsByName', (r) => r.existsByName('ws-1', 'x')],
        ['maxSortOrder', (r) => r.maxSortOrder('ws-1')],
        ['update', (r) => r.update('ps-1', 'ws-1', {isActive: false})],
        ['softDelete', (r) => r.softDelete('ps-1', 'ws-1')],
        ['reorder', (r) => r.reorder('ws-1', [{id: 'ps-1', sortOrder: 1}])],
    ])('Rule E: %s ผูก workSpaceId และแตะเฉพาะสูตรที่ไม่ถูกลบ', async (_name, call) => {
        const {repo, queries} = setup();
        await call(repo);
        expect(queries.length).toBeGreaterThan(0);
        for (const query of queries) {
            expect(isScopedTo(query.args?.where, 'ws-1')).toBe(true);
            expect(query.args?.where).toMatchObject({deletedAt: null});
        }
    });

    // review L5 — P2002 จาก index คู่ (แป้ง, ไส้) ต้องไม่ถูกแปลเป็น "ชื่อสูตรซ้ำ" (adapter-pg รายงานชื่อ index ใน meta)
    it.each([
        ['PresetItem_presetId_productId_attribute_key', PresetDuplicateItemError],
        ['Preset_workSpaceId_lower_name_active_key', PresetNameExistError],
    ] as const)('P2002 จาก index %s → error ที่ตรงกัน', async (index, expected) => {
        const error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002', clientVersion: 'test', meta: {driverAdapterError: {cause: {constraint: {index}}}},
        });
        const client = {preset: {create: vi.fn().mockRejectedValue(error)}};
        await expect(new PresetPrismaRepository(client as never).create(
            PresetEntity.create({workSpaceId: 'ws-1', name: 'x', packTypeId: 'pk-1', isActive: true, sortOrder: 0, items}),
        )).rejects.toBeInstanceOf(expected);
    });
});
