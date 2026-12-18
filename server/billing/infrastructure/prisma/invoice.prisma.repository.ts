import {Invoice, InvoiceItem, ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {InvoiceEntity, InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {IInvoiceRepository, InvoiceDeleteResult, InvoiceItemReviseChanges} from "@/server/billing/domain/repositories/invoice.repository";
import {IResponseListInvoice, RequestListInvoiceCommand} from "@/server/billing/applications/dto/invoice.dto";
import {floorBaht, roundMoney} from "@/server/share/libs/money";

type InvoiceWithItems = Invoice & { items: InvoiceItem[] };
type PrismaClientLike = PrismaClient | ITransactionClient;

// รับ PrismaClientLike (ไม่ใช่ PrismaClient อย่างเดียว) เพราะ reviseItems() ไม่เปิด $transaction ของตัวเองแล้ว —
// ผู้เรียก (InvoiceItemReviseUseCase) เป็นคนเปิด transaction ผ่าน IUnitOfWork แล้วส่ง tx ที่ผูกกับ
// MeterRecordPrismaRepository (คนละ domain) เข้ามาพร้อมกัน ดู docs/feature/billing/plan-adjust-invoice.md
export class InvoicePrismaRepository implements IInvoiceRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async list(request: RequestListInvoiceCommand): Promise<IResponseListInvoice> {
        const {filter, skip, take} = request;
        const whereCondition: Prisma.InvoiceWhereInput = {
            billingCycleId: filter.billingCycleId,
            roomId: filter.roomId,
            status: filter.status,
            deletedAt: null,
            cycle: {
                workSpaceId: filter.workSpaceId,
                deletedAt: null,
            },
        };
        const total = await this.client.invoice.count({
            where: whereCondition,
        });
        const data = await this.client.invoice.findMany({
            where: whereCondition,
            skip,
            take,
            include: {items: true},
            orderBy: {createdAt: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item).toJSON())};
    }

    public async findById(id: string, workSpaceId: string): Promise<InvoiceEntity | null> {
        const invoice = await this.client.invoice.findFirst({
            where: {id, deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
            include: {items: true},
        });
        return invoice ? this.toDomain(invoice) : null;
    }

    public async findByRoomAndCycle(roomId: string, billingCycleId: string): Promise<InvoiceEntity | null> {
        const invoice = await this.client.invoice.findFirst({
            where: {roomId, billingCycleId, deletedAt: null},
            include: {
                items: {
                    where: {
                        deletedAt: null,
                        isActive: true,
                    }
                }
            },
        });
        return invoice ? this.toDomain(invoice) : null;
    }

    // ไม่เปิด $transaction เอง — ผู้เรียก (InvoiceMarkPaidUseCase / InvoiceConfirmPaymentUseCase) เปิดผ่าน Unit of Work
    // ทุกอย่างด้านล่างจึงไปด้วยกันกับการบันทึกสลิป docs/fix/billing/confirm-payment-full-amount.md
    public async markPaid(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null> {
        const existing = await this.client.invoice.findFirst({
            where: {id, deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
            select: {billingCycleId: true},
        });
        if (!existing) {
            return null;
        }
        const billingCycleId = existing.billingCycleId;

        // lock รอบก่อน (ลำดับ รอบ→บิล เหมือน BillingCyclePrismaRepository.markAllWithStatus) — 2 ห้องสุดท้ายยืนยันพร้อมกัน
        // คนหลังรอแล้วนับเห็นของคนแรก → รอบถูกปิดเป็น PAID เสมอ ไม่ค้าง PUBLISHED
        await this.client.$queryRaw`SELECT 1 FROM "billing"."BillingCycle" WHERE "id" = ${billingCycleId} FOR UPDATE`;

        // เปลี่ยนเฉพาะบิลที่ยังเป็น PUBLISHED — ยืนยันซ้ำ/พร้อมกันได้ผลครั้งเดียว
        const {count} = await this.client.invoice.updateMany({
            where: {id, status: 'PUBLISHED', deletedAt: null},
            data: {status: 'PAID'},
        });
        if (count === 0) {
            return null;
        }
        await this.client.billingCycleEvent.create({
            data: {workSpaceId, billingCycleId, invoiceId: id, action: 'INVOICE_MARK_PAID', actorId},
        });

        const unpaid = await this.client.invoice.count({
            where: {billingCycleId, status: {not: 'PAID'}, deletedAt: null},
        });
        if (unpaid === 0) {
            await this.client.billingCycle.update({where: {id: billingCycleId}, data: {status: 'PAID'}});
            await this.client.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId, action: 'MARK_PAID', actorId},
            });
        }

        const invoice = await this.client.invoice.findUniqueOrThrow({where: {id}, include: {items: true}});
        return this.toDomain(invoice);
    }

    // ต่อ invoice เดียว ไม่แตะ BillingCycle.status เลย (mirror markPaid() ข้างบน กลับทิศทาง DRAFT→PUBLISHED)
    // — เติม path ที่หายไปให้ invoice ที่ถูกสร้างเข้ารอบที่ publish/paid ไปแล้ว (ดู
    // docs/feature/billing/allow-publish-single-invoice.md) ไม่มี cascade กลับไปที่ cycle เพื่อกัน
    // การ downgrade invoice ที่ PAID ไปแล้วในรอบเดียวกันกลับเป็น PUBLISHED โดยไม่ตั้งใจ
    public async publishSingle(id: string, workSpaceId: string, actorId: string): Promise<InvoiceEntity | null> {
        const existing = await this.client.invoice.findFirst({
            where: {
                id,
                status: 'DRAFT',
                deletedAt: null,
                cycle: {
                    workSpaceId,
                    deletedAt: null,
                },
            },
        });
        if (!existing) {
            return null;
        }

        const updated = await this.client.$transaction(async (tx) => {
            const invoice = await tx.invoice.update({
                where: {id},
                data: {status: 'PUBLISHED'},
                include: {items: true},
            });
            await tx.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId: invoice.billingCycleId, invoiceId: invoice.id, action: 'INVOICE_PUBLISH', actorId},
            });
            return invoice;
        });
        return this.toDomain(updated);
    }

    public async deleteDraft(id: string, workSpaceId: string, actorId: string): Promise<InvoiceDeleteResult | null> {
        return (this.client as PrismaClient).$transaction(async (tx) => {
            // เงื่อนไข DRAFT อยู่ใน where ของการเขียนเอง — บิลที่ถูกเผยแพร่แทรกเข้ามาจะ count = 0 ไม่ถูกลบ
            const deletedAt = new Date();
            const {count} = await tx.invoice.updateMany({
                where: {id, status: 'DRAFT', deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
                data: {deletedAt},
            });
            if (count === 0) return null;

            const invoice = await tx.invoice.findUniqueOrThrow({where: {id}, include: {items: true}});
            const cycleId = invoice.billingCycleId;
            const remaining = await tx.invoice.aggregate({
                where: {billingCycleId: cycleId, deletedAt: null},
                _sum: {grandTotal: true},
                _count: {_all: true},
            });
            const totalAmount = roundMoney(remaining._sum.grandTotal?.toNumber() ?? 0, 0);
            const cycle = await tx.billingCycle.update({where: {id: cycleId}, data: {totalAmount}});

            await tx.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId: cycleId, invoiceId: id, action: 'INVOICE_CANCEL', actorId},
            });

            // รอบร่างที่ไม่เหลือบิล = เท่ากับลบทั้งรอบ (Rule E) — รอบที่เผยแพร่แล้วคงไว้
            const cycleDeleted = remaining._count._all === 0 && cycle.status === 'DRAFT';
            if (cycleDeleted) {
                await tx.billingCycle.update({where: {id: cycleId}, data: {deletedAt}});
                await tx.billingCycleEvent.create({
                    data: {workSpaceId, billingCycleId: cycleId, action: 'DELETE', actorId},
                });
            }
            return {invoice: this.toDomain(invoice), cycleDeleted};
        });
    }

    public async countNonPaid(billingCycleId: string, workSpaceId: string): Promise<number> {
        return this.client.invoice.count({
            where: {
                billingCycleId,
                status: {not: 'PAID'},
                deletedAt: null,
                cycle: {workSpaceId, deletedAt: null},
            },
        });
    }

    public async aggregateOverdue(workSpaceId: string, before: Date): Promise<{ count: number; amount: number }> {
        const result = await this.client.invoice.aggregate({
            where: {
                status: 'PUBLISHED',
                deletedAt: null,
                cycle: {workSpaceId, deletedAt: null, dueDate: {lt: before}},
            },
            _count: {_all: true},
            _sum: {grandTotal: true},
        });
        return {count: result._count._all, amount: result._sum.grandTotal?.toNumber() ?? 0};
    }

    public async countDraft(workSpaceId: string): Promise<number> {
        return this.client.invoice.count({
            where: {status: 'DRAFT', deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
        });
    }

    public async findPublishedRoomIds(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<string[]> {
        const rows = await this.client.invoice.findMany({
            where: {
                status: {in: ['PUBLISHED', 'PAID']},
                deletedAt: null,
                cycle: {workSpaceId, cycleMonth, cycleYear, deletedAt: null},
            },
            select: {roomId: true},
        });
        return rows.map((row) => row.roomId);
    }

    public async reviseItems(invoiceId: string, changes: InvoiceItemReviseChanges, reason: string, actorId: string, workSpaceId: string): Promise<InvoiceEntity | null> {
        const invoice = await this.client.invoice.findFirst({
            where: {id: invoiceId, deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
        });
        if (!invoice) return null;

        // thin pointer event เท่านั้น (ไม่เก็บ before/after diff) — this.client ผูกกับ $transaction ของ
        // InvoiceItemReviseUseCase's Unit of Work อยู่แล้วเมื่อเรียกผ่าน flow ปกติ จึง atomic กับ write ด้านล่างทั้งหมด
        // metadata เป็นแค่สรุปจำนวน+เหตุผลของการแก้ไขครั้งนี้ (ยังไม่ใช่ diff) ให้ timeline บอกได้ว่า "เกิดอะไรขึ้น"
        // มากกว่าแค่ "มีการแก้ไข"
        await this.client.billingCycleEvent.create({
            data: {
                workSpaceId,
                billingCycleId: invoice.billingCycleId,
                invoiceId,
                action: 'INVOICE_ITEM_REVISE',
                actorId,
                metadata: {
                    reason,
                    updatedCount: changes.updates.length,
                    deletedCount: changes.deletes.length,
                    createdCount: changes.creates.length,
                },
            },
        });

        // deactivate item เดิมทั้งหมด (update + delete) เป็นคำสั่งเดียว — ไม่ findFirst ก่อนเพราะ orchestrator
        // validate ว่า item มีอยู่จริงและเป็นของ invoice นี้ไปแล้วภายใน transaction เดียวกัน (ดู
        // docs/fix/billing/invoice-item-revise-batch-writes.md)
        const deactivateIds = [...changes.updates.map((u) => u.itemId), ...changes.deletes.map((d) => d.itemId)];
        if (deactivateIds.length > 0) {
            await this.client.invoiceItem.updateMany({
                where: {id: {in: deactivateIds}, invoiceId, isActive: true, deletedAt: null},
                data: {isActive: false},
            });
        }

        // สร้างแถวใหม่ทั้งหมด (replacement ของ update + แถวใหม่จาก create) เป็นคำสั่งเดียว
        const createInputs: Prisma.InvoiceItemCreateManyInput[] = [
            ...changes.updates.map(({itemId, name, category, amount, sourceId}) => ({
                invoiceId, name, amount, category, sourceId, isActive: true, reason, referenceId: itemId, actorId,
            })),
            ...changes.creates.map(({name, category, amount, sourceId}) => ({
                invoiceId, name, amount, category, sourceId, isActive: true, reason, referenceId: null, actorId,
            })),
        ];
        if (createInputs.length > 0) {
            await this.client.invoiceItem.createMany({data: createInputs});
        }

        const itemsSum = await this.client.invoiceItem.aggregate({
            where: {invoiceId, isActive: true},
            _sum: {amount: true},
        });
        // ยอดชำระปัดลงเป็นบาทเต็ม — กติกาเดียวกับตอนสร้างบิล ดู docs/fix/billing/floor-invoice-total.md
        const grandTotal = floorBaht(itemsSum._sum.amount?.toNumber() ?? 0);
        await this.client.invoice.update({where: {id: invoiceId}, data: {grandTotal}});

        const cycleTotals = await this.client.invoice.aggregate({
            where: {billingCycleId: invoice.billingCycleId, deletedAt: null},
            _sum: {grandTotal: true},
        });
        const totalAmount = roundMoney(cycleTotals._sum.grandTotal?.toNumber() ?? 0, 0);
        await this.client.billingCycle.update({where: {id: invoice.billingCycleId}, data: {totalAmount}});

        return this.findById(invoiceId, workSpaceId);
    }

    public async createSingle(billingCycleId: string, roomId: string, grandTotal: number, items: InvoiceItemProps[], actorId: string): Promise<InvoiceEntity> {
        const created = await this.client.invoice.create({
            data: {
                billingCycleId,
                roomId,
                grandTotal,
                status: 'DRAFT',
                actorId,
                items: {
                    create: items.map((item) => ({
                        name: item.name,
                        amount: item.amount,
                        category: item.category,
                        sourceId: item.sourceId,
                        isActive: item.isActive ?? true,
                        reason: item.reason ?? 'บันทึกประจำเดือน',
                        referenceId: item.referenceId ?? null,
                        actorId,
                    })),
                },
            },
            include: {items: true},
        });
        return this.toDomain(created);
    }

    private toDomain(prismaData: InvoiceWithItems): InvoiceEntity {
        const props: InvoiceProps = {
            id: prismaData.id,
            billingCycleId: prismaData.billingCycleId,
            roomId: prismaData.roomId,
            grandTotal: prismaData.grandTotal.toNumber(),
            status: prismaData.status,
            items: prismaData.items.map((item): InvoiceItemProps => ({
                id: item.id,
                invoiceId: item.invoiceId,
                name: item.name,
                amount: item.amount.toNumber(),
                category: item.category,
                sourceId: item.sourceId,
                isActive: item.isActive,
                reason: item.reason,
                referenceId: item.referenceId,
                actorId: item.actorId,
                createdAt: item.createdAt,
            })),
            actorId: prismaData.actorId,
            createdAt: prismaData.createdAt,
            updatedAt: prismaData.updatedAt,
            deletedAt: prismaData.deletedAt,
        };
        return InvoiceEntity.create(props);
    }
}
