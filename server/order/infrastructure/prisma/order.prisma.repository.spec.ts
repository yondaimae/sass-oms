import {describe, it, expect, vi, beforeAll, afterAll} from 'vitest';
import {randomBytes} from 'crypto';
import {Prisma} from '@/server/share/libs/prisma';
import {OrderPrismaRepository} from './order.prisma.repository';
import {order} from '@/server/order/testing/orderTesting.mock';

// B4 — ตรวจ query ที่ repository ส่งจริง (ไม่ต่อ DB) · การรวมยอดจริงอยู่ใน order.prisma.repository.int-spec.ts
const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
beforeAll(() => {
    process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
});
afterAll(() => {
    process.env.PROFILE_PII_ENCRYPTION_KEY = original;
});

const dbRow = (customerName: string, overrides: Record<string, unknown> = {}) => ({
    id: 'o-1', workSpaceId: 'ws-1', customerName, channel: 'LINE',
    orderedOn: new Date('2026-12-20T00:00:00.000Z'), dueOn: new Date('2026-12-24T00:00:00.000Z'),
    itemsAmount: new Prisma.Decimal('450.00'), shippingAmount: new Prisma.Decimal('50.50'),
    status: 'PENDING', note: null, createdAt: new Date(), updatedAt: new Date(), doneAt: null, cancelledAt: null,
    items: [{id: 'i-1', productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
        ballCount: 10, presetId: null, sortOrder: 0}],
    packs: [{id: 'k-1', packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 1, sortOrder: 0}],
    presets: [],
    ...overrides,
});

// client ปลอมที่บันทึกลำดับคำสั่ง + argument
const recordingClient = (opts: { updateCount?: number; deleteCount?: number; row?: unknown } = {}) => {
    const calls: string[] = [];
    const args = new Map<string, unknown>();
    const fn = (name: string, result: (input: unknown) => unknown) => vi.fn(async (input: unknown) => {
        calls.push(name);
        args.set(name, input);
        return result(input);
    });
    const client: Record<string, unknown> = {
        order: {
            create: fn('order.create', (input) => {
                const {customerName, note} = (input as { data: { customerName: string; note: string | null } }).data;
                return dbRow(customerName, {note});
            }),
            findFirst: fn('order.findFirst', () => opts.row ?? null),
            findMany: fn('order.findMany', () => []),
            updateMany: fn('order.updateMany', () => ({count: opts.updateCount ?? 1})),
            deleteMany: fn('order.deleteMany', () => ({count: opts.deleteCount ?? 1})),
        },
        orderItem: {deleteMany: fn('orderItem.deleteMany', () => ({count: 1})), createMany: fn('orderItem.createMany', () => ({count: 1}))},
        orderPack: {deleteMany: fn('orderPack.deleteMany', () => ({count: 1})), createMany: fn('orderPack.createMany', () => ({count: 1}))},
        orderPreset: {deleteMany: fn('orderPreset.deleteMany', () => ({count: 1})), createMany: fn('orderPreset.createMany', () => ({count: 1}))},
    };
    client.$transaction = vi.fn(async (callback: (tx: unknown) => unknown) => {
        calls.push('$transaction');
        return callback(client);
    });
    return {client, calls, args};
};

const replaceData = () => {
    const {id: _id, workSpaceId: _ws, status: _s, ...rest} = order().toJSON();
    return {...rest, customerName: 'คุณบี'};
};

describe('OrderPrismaRepository (B4)', () => {
    describe('Rule H: PII', () => {
        it('Rule H: ชื่อลูกค้าเก็บแบบเข้ารหัส อ่านกลับเป็นข้อความเดิม', async () => {
            const {client, args} = recordingClient();
            const saved = await new OrderPrismaRepository(client as never).create(order({customerName: 'คุณแอน 081-xxx'}));
            const written = (args.get('order.create') as { data: { customerName: string } }).data.customerName;
            expect(written).not.toContain('คุณแอน');
            expect(written.startsWith('v2.')).toBe(true);
            expect(saved.customerName).toBe('คุณแอน 081-xxx');
        });

        it('B4c: หมายเหตุเก็บแบบเข้ารหัส (ไม่มี plaintext) อ่านกลับเป็นข้อความเดิม', async () => {
            const {client, args} = recordingClient();
            const saved = await new OrderPrismaRepository(client as never).create(order({note: 'ส่งซอย 5 โทร 081-234-5678'}));
            const written = (args.get('order.create') as { data: { note: string } }).data.note;
            expect(written).not.toContain('081-234-5678');
            expect(written).not.toContain('ซอย');
            expect(written.startsWith('v2.')).toBe(true);
            expect(saved.note).toBe('ส่งซอย 5 โทร 081-234-5678');
        });

        it('B4c: หมายเหตุ null เก็บเป็น null และอ่านกลับเป็น null', async () => {
            const {client, args} = recordingClient();
            const saved = await new OrderPrismaRepository(client as never).create(order({note: null}));
            expect((args.get('order.create') as { data: { note: string | null } }).data.note).toBeNull();
            expect(saved.note).toBeNull();
        });

        it('B4c: แถวเก่าที่หมายเหตุเป็น plaintext ยังอ่านได้ (ยังไม่ backfill)', async () => {
            const {client} = recordingClient({row: dbRow('x', {note: 'ฝากไว้หน้าบ้าน'})});
            const found = await new OrderPrismaRepository(client as never).findById('o-1', 'ws-1');
            expect(found?.note).toBe('ฝากไว้หน้าบ้าน');
        });

        it('B4c: แก้ออเดอร์ → หมายเหตุที่บันทึกใหม่ถูกเข้ารหัส', async () => {
            const {client, args} = recordingClient({row: dbRow('x')});
            await new OrderPrismaRepository(client as never).replacePending('o-1', 'ws-1', {...replaceData(), note: 'โทร 0812345678'});
            const written = (args.get('order.updateMany') as { data: { note: string } }).data.note;
            expect(written).not.toContain('0812345678');
            expect(written.startsWith('v2.')).toBe(true);
        });
    });

    it('Rule A: วันที่เขียนเป็น DATE เที่ยงคืน UTC และอ่านกลับเป็นวันเดิม · เงิน Decimal → number', async () => {
        const {client, args} = recordingClient();
        const saved = await new OrderPrismaRepository(client as never).create(order());
        const data = (args.get('order.create') as { data: { orderedOn: Date; dueOn: Date } }).data;
        expect(data.dueOn.toISOString()).toBe('2026-12-24T00:00:00.000Z');
        expect(saved.dueOn).toBe('2026-12-24');
        expect(saved.shippingAmount).toBe(50.5);
    });

    it('Rule G: อ่านรายการ/ออเดอร์เดียว scope workSpaceId เสมอ · รายการค้างเรียงวันส่งใกล้สุดก่อน', async () => {
        const {client, args} = recordingClient();
        const repo = new OrderPrismaRepository(client as never);
        await repo.list('ws-1', 'PENDING');
        expect(args.get('order.findMany')).toMatchObject({
            where: {workSpaceId: 'ws-1', status: 'PENDING'},
            orderBy: [{dueOn: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}],
        });
        await repo.findById('o-1', 'ws-1');
        expect(args.get('order.findFirst')).toMatchObject({where: {id: 'o-1', workSpaceId: 'ws-1'}});
    });

    it('Rule F: แก้ = แทนแถวขนม/แพ็กทั้งชุดในธุรกรรมเดียว เฉพาะออเดอร์ค้างของร้านนี้', async () => {
        const {client, calls, args} = recordingClient({row: dbRow('x')});
        await new OrderPrismaRepository(client as never).replacePending('o-1', 'ws-1', replaceData());
        // B4b — สูตรที่เติม (OrderPreset) ถูกแทนทั้งชุดในธุรกรรมเดียวกับแถวขนม/แพ็ก
        expect(calls.slice(0, 8)).toEqual(['$transaction', 'order.updateMany', 'orderItem.deleteMany', 'orderPack.deleteMany', 'orderPreset.deleteMany',
            'orderItem.createMany', 'orderPack.createMany', 'orderPreset.createMany']);
        expect(args.get('orderPreset.deleteMany')).toEqual({where: {orderId: 'o-1', workSpaceId: 'ws-1'}});
        expect(args.get('order.updateMany')).toMatchObject({where: {id: 'o-1', workSpaceId: 'ws-1', status: 'PENDING'}});
        const written = (args.get('order.updateMany') as { data: { customerName: string } }).data.customerName;
        expect(written.startsWith('v2.')).toBe(true);
        expect(args.get('orderItem.deleteMany')).toEqual({where: {orderId: 'o-1', workSpaceId: 'ws-1'}});
        expect((args.get('orderItem.createMany') as { data: unknown[] }).data[0]).toMatchObject({orderId: 'o-1', workSpaceId: 'ws-1', ballCount: 10});
    });

    it('Rule F: ออเดอร์ไม่ค้าง/ร้านอื่น → ไม่แตะแถวขนม/แพ็กเลย', async () => {
        const {client, calls} = recordingClient({updateCount: 0});
        expect(await new OrderPrismaRepository(client as never).replacePending('o-1', 'ws-1', replaceData())).toBeNull();
        expect(calls).toEqual(['$transaction', 'order.updateMany']);
    });

    it('Rule F: ยกเลิกเฉพาะออเดอร์ค้างของร้านนี้ (เปลี่ยนสถานะ ไม่ลบแถว)', async () => {
        const {client, calls, args} = recordingClient();
        const at = new Date('2026-12-21T03:00:00.000Z');
        expect(await new OrderPrismaRepository(client as never).cancelPending('o-1', 'ws-1', at)).toBe(true);
        expect(args.get('order.updateMany')).toEqual({where: {id: 'o-1', workSpaceId: 'ws-1', status: 'PENDING'}, data: {status: 'CANCELLED', cancelledAt: at}});
        expect(calls).not.toContain('order.deleteMany');
    });

    it('B6 Rule E: เสร็จแล้วเฉพาะออเดอร์ค้างของร้านนี้ — updateMany ตั้ง DONE + doneAt (ไม่ลบแถว) · ไม่ได้แถว = false', async () => {
        const {client, calls, args} = recordingClient();
        const at = new Date('2026-12-23T03:00:00.000Z');
        expect(await new OrderPrismaRepository(client as never).markDonePending('o-1', 'ws-1', at)).toBe(true);
        expect(args.get('order.updateMany')).toEqual({where: {id: 'o-1', workSpaceId: 'ws-1', status: 'PENDING'}, data: {status: 'DONE', doneAt: at}});
        expect(calls).not.toContain('order.deleteMany');
        const none = recordingClient({updateCount: 0});
        expect(await new OrderPrismaRepository(none.client as never).markDonePending('o-1', 'ws-1', at)).toBe(false);
    });

    it('Rule F: ลบถาวรเฉพาะออเดอร์ที่ยกเลิกแล้วของร้านนี้ — คำสั่งเดียว แถวขนม/แพ็กหายตาม (Cascade)', async () => {
        const {client, args} = recordingClient({deleteCount: 0});
        expect(await new OrderPrismaRepository(client as never).deleteCancelled('o-1', 'ws-1')).toBe(false);
        expect(args.get('order.deleteMany')).toEqual({where: {id: 'o-1', workSpaceId: 'ws-1', status: 'CANCELLED'}});
    });
});
