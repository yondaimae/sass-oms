import {ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {readPII, writePII} from "@/server/share/libs/crypto/piiField";
import {OrderEntity, OrderChannelValue, OrderStatusValue} from "@/server/order/domain/entities/order.entity";
import {
    IOrderRepository,
    OrderContent,
    OrderItemInput,
    OrderListStatus,
    OrderPackInput,
    OrderPresetInput,
} from "@/server/order/domain/repositories/order.repository";
import {dbDateToIsoDate, isoDateToDbDate} from "@/server/order/domain/services/orderDate.service";

// B4 — docs/feature/bakery/B4-order-entry.md
// - ทุก query scope workSpaceId · สถานะอยู่ใน where ของคำสั่งเขียนเสมอ (แก้/ยกเลิก = PENDING · ลบ = CANCELLED) กันแข่งกันเปลี่ยนสถานะ
// - customerName และ note เข้ารหัสด้วย writePII ตอนเขียน / readPII ตอนอ่าน (entity ถือ plaintext · ค้นหาด้วยชื่อ/หมายเหตุไม่ได้)
// - วันที่ = คอลัมน์ DATE (Date เที่ยงคืน UTC) ↔ "YYYY-MM-DD" · เงิน Decimal → number ที่นี่
// - แก้ออเดอร์ = interactive transaction: updateMany ไม่เจอ (ไม่ค้าง/ร้านอื่น) หยุดก่อนแตะแถวขนม/แพ็ก
//   repository เปิดธุรกรรมเองเสมอ · ได้ ITransactionClient (int test ที่ rollback ทุกข้อ / Unit of Work ของผู้เรียก) = Prisma ทำเป็น SAVEPOINT ให้
const PII_REF = {table: 'Order', field: 'customerName'};
// B4c — note อาจมีเบอร์/ที่อยู่ลูกค้า → เข้ารหัสเหมือนชื่อ (แถวเก่าที่เป็น plaintext ยังอ่านได้ · บันทึกออเดอร์ซ้ำ = เข้ารหัส)
const NOTE_PII_REF = {table: 'Order', field: 'note'};
const INCLUDE = {
    items: {orderBy: [{sortOrder: 'asc'}, {id: 'asc'}]},
    packs: {orderBy: [{sortOrder: 'asc'}, {id: 'asc'}]},
    presets: {orderBy: [{sortOrder: 'asc'}, {id: 'asc'}]},
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof INCLUDE }>;

const ORDER_BY: Record<OrderListStatus, Prisma.OrderOrderByWithRelationInput[]> = {
    PENDING: [{dueOn: 'asc'}, {createdAt: 'asc'}, {id: 'asc'}],
    CANCELLED: [{cancelledAt: 'desc'}, {id: 'desc'}],
    DONE: [{doneAt: 'desc'}, {id: 'desc'}],
};

// B6b — หน้า "เสร็จแล้ว" แสดง 50 ใบล่าสุด
export const DONE_LIST_LIMIT = 50;

type Client = PrismaClient | ITransactionClient;

// Prisma 7: $transaction บน tx client = nested transaction ที่ทำงานเป็น SAVEPOINT (ล้มกลางทาง → ย้อนเฉพาะงานนี้ tx ของผู้เรียกใช้ต่อได้)
// type ของ TransactionClient ไม่ประกาศ $transaction แต่ runtime มี (review L6)
const runAtomically = <T>(client: Client, fn: (tx: ITransactionClient) => Promise<T>): Promise<T> =>
    (client as PrismaClient).$transaction((tx) => fn(tx));

export class OrderPrismaRepository implements IOrderRepository {
    constructor(private readonly client: Client) {
    }

    async list(workSpaceId: string, status: OrderListStatus): Promise<OrderEntity[]> {
        const rows = await this.client.order.findMany({where: {workSpaceId, status}, include: INCLUDE, orderBy: ORDER_BY[status], ...(status === 'DONE' ? {take: DONE_LIST_LIMIT} : {})});
        return rows.map((row) => this.toDomain(row));
    }

    async findById(id: string, workSpaceId: string): Promise<OrderEntity | null> {
        const row = await this.client.order.findFirst({where: {id, workSpaceId}, include: INCLUDE});
        return row ? this.toDomain(row) : null;
    }

    async create(entity: OrderEntity): Promise<OrderEntity> {
        const data = entity.toJSON();
        // ออเดอร์ + แถวขนม + แพ็ก ในคำสั่งเดียว (nested createMany = atomic)
        const row = await this.client.order.create({
            data: {
                workSpaceId: data.workSpaceId,
                ...this.toContentPersistence(data),
                status: data.status,
                items: {createMany: {data: data.items.map((item) => this.toItemPersistence(item, data.workSpaceId))}},
                packs: {createMany: {data: data.packs.map((pack) => this.toPackPersistence(pack, data.workSpaceId))}},
                presets: {createMany: {data: data.presets.map((preset) => this.toPresetPersistence(preset, data.workSpaceId))}},
            },
            include: INCLUDE,
        });
        return this.toDomain(row);
    }

    async replacePending(id: string, workSpaceId: string, data: OrderContent): Promise<OrderEntity | null> {
        const found = await runAtomically(this.client, async (tx) => {
            const result = await tx.order.updateMany({where: {id, workSpaceId, status: 'PENDING'}, data: this.toContentPersistence(data)});
            if (result.count === 0) return false;
            await tx.orderItem.deleteMany({where: {orderId: id, workSpaceId}});
            await tx.orderPack.deleteMany({where: {orderId: id, workSpaceId}});
            await tx.orderPreset.deleteMany({where: {orderId: id, workSpaceId}});
            await tx.orderItem.createMany({data: data.items.map((item) => ({...this.toItemPersistence(item, workSpaceId), orderId: id}))});
            await tx.orderPack.createMany({data: data.packs.map((pack) => ({...this.toPackPersistence(pack, workSpaceId), orderId: id}))});
            await tx.orderPreset.createMany({data: data.presets.map((preset) => ({...this.toPresetPersistence(preset, workSpaceId), orderId: id}))});
            return true;
        });
        return found ? this.findById(id, workSpaceId) : null;
    }

    async cancelPending(id: string, workSpaceId: string, cancelledAt: Date): Promise<boolean> {
        const result = await this.client.order.updateMany({where: {id, workSpaceId, status: 'PENDING'}, data: {status: 'CANCELLED', cancelledAt}});
        return result.count > 0;
    }

    async markDonePending(id: string, workSpaceId: string, doneAt: Date): Promise<boolean> {
        // B6 — สถานะอยู่ใน where เสมอ: ร้านอื่น/ยกเลิกแล้ว/เสร็จไปแล้ว = ไม่แตะแถว (กันแข่งกันเปลี่ยนสถานะ + ไม่เขียน doneAt ทับ)
        const result = await this.client.order.updateMany({where: {id, workSpaceId, status: 'PENDING'}, data: {status: 'DONE', doneAt}});
        return result.count > 0;
    }

    async reopenDone(id: string, workSpaceId: string): Promise<boolean> {
        // B6b — สถานะอยู่ใน where เสมอ: ร้านอื่น/ค้าง/ยกเลิก = ไม่แตะแถว · แถวขนม/สูตร/แพ็กไม่ถูกแตะ (กลับมาเหมือนเดิมทุกอย่าง)
        const result = await this.client.order.updateMany({where: {id, workSpaceId, status: 'DONE'}, data: {status: 'PENDING', doneAt: null}});
        return result.count > 0;
    }

    async deleteCancelled(id: string, workSpaceId: string): Promise<boolean> {
        // แถวขนม/แพ็ก onDelete: Cascade — คำสั่งเดียว atomic
        const result = await this.client.order.deleteMany({where: {id, workSpaceId, status: 'CANCELLED'}});
        return result.count > 0;
    }

    private toContentPersistence(data: Omit<OrderContent, 'items' | 'packs'>) {
        return {
            customerName: writePII(data.customerName) as string,
            channel: data.channel,
            orderedOn: isoDateToDbDate(data.orderedOn),
            dueOn: isoDateToDbDate(data.dueOn),
            itemsAmount: data.itemsAmount,
            shippingAmount: data.shippingAmount,
            note: writePII(data.note),
        };
    }

    private toItemPersistence(item: OrderItemInput, workSpaceId: string) {
        return {
            workSpaceId,
            productId: item.productId,
            productAttributeId: item.productAttributeId,
            productName: item.productName,
            attributeName: item.attributeName,
            ballCount: item.ballCount,
            presetId: item.presetId,
            sortOrder: item.sortOrder,
        };
    }

    private toPackPersistence(pack: OrderPackInput, workSpaceId: string) {
        return {
            workSpaceId,
            packTypeId: pack.packTypeId,
            packTypeName: pack.packTypeName,
            packBallCount: pack.packBallCount,
            quantity: pack.quantity,
            sortOrder: pack.sortOrder,
        };
    }

    private toPresetPersistence(preset: OrderPresetInput, workSpaceId: string) {
        return {workSpaceId, presetId: preset.presetId, presetName: preset.presetName, quantity: preset.quantity, sortOrder: preset.sortOrder};
    }

    private toDomain(row: OrderRow): OrderEntity {
        return OrderEntity.create({
            id: row.id,
            workSpaceId: row.workSpaceId,
            customerName: readPII(row.customerName, PII_REF) ?? '',
            channel: row.channel as OrderChannelValue,
            orderedOn: dbDateToIsoDate(row.orderedOn),
            dueOn: dbDateToIsoDate(row.dueOn),
            itemsAmount: row.itemsAmount.toNumber(),
            shippingAmount: row.shippingAmount.toNumber(),
            status: row.status as OrderStatusValue,
            note: readPII(row.note, NOTE_PII_REF),
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            doneAt: row.doneAt,
            cancelledAt: row.cancelledAt,
            items: row.items.map((item) => ({
                id: item.id,
                productId: item.productId,
                productAttributeId: item.productAttributeId,
                productName: item.productName,
                attributeName: item.attributeName,
                ballCount: item.ballCount,
                presetId: item.presetId,
                sortOrder: item.sortOrder,
            })),
            packs: row.packs.map((pack) => ({
                id: pack.id,
                packTypeId: pack.packTypeId,
                packTypeName: pack.packTypeName,
                packBallCount: pack.packBallCount,
                quantity: pack.quantity,
                sortOrder: pack.sortOrder,
            })),
            presets: row.presets.map((preset) => ({
                id: preset.id,
                presetId: preset.presetId,
                presetName: preset.presetName,
                quantity: preset.quantity,
                sortOrder: preset.sortOrder,
            })),
        });
    }
}
