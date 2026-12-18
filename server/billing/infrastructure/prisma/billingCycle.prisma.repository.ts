import {BillingCycle, Invoice, InvoiceItem, ITransactionClient, Prisma, PrismaClient,} from "@/server/share/libs/prisma";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";
import {InvoiceItemProps, ItemCategory} from "@/server/billing/domain/entities/invoiceItem.entity";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {
    IResponseListBillingCycle,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";
import {BillingGenerationData, ComputedInvoiceData} from "@/server/billing/domain/services/billingCalculation.service";
import {BillingGenerationPeriod} from "@/server/billing/domain/repositories/billingCycle.repository";
import {REASON_CARRIED_OVER, REASON_CORRECTION, REASON_DEFERRED} from "@/server/billing/domain/constants/auditReason.constant";
import {specialChargeDateOfCycle} from "@/server/billing/domain/services/specialChargeDate.policy";
import {floorBaht, roundMoney} from "@/server/share/libs/money";

type BillingCycleWithInvoices = BillingCycle & {
    invoices?: (Invoice & { items: InvoiceItem[] })[];
};

// บิลร่างที่จะถูกแทนเปลี่ยนสถานะไปแล้วระหว่างทาง — throw ใน $transaction เพื่อ rollback แล้วแปลงเป็น null
class DraftReplaceConflict extends Error {
}

export class BillingCyclePrismaRepository implements IBillingCycleRepository {
    constructor(private readonly client: PrismaClient) {
    }

    public async findByMonth(workSpaceId: string, month: number, year: number): Promise<BillingCycleEntity | null> {
        const existing = await this.client.billingCycle.findFirst({
            where: {
                workSpaceId,
                deletedAt: null,
                cycleMonth: month,
                cycleYear: year,
            },
            // บิลที่ลบแล้ว (ลบบิลร่างรายห้อง) ไม่นับ — docs/fix/billing/draft-bill-delete-and-recreate.md Rule D
            include: {invoices: {where: {deletedAt: null}, include: {items: true}}},
        });
        return existing ? this.toDomain(existing) : null;
    }

    // ห้อง + ค่าเช่ามาจาก RoomPublicService ผ่าน orchestrator — ที่นี่อ่านเฉพาะตารางของ billing แบบ batch (1 query ต่อตาราง ไม่วนต่อห้อง)
    // แล้ว group ด้วย roomId — period.from/to คือช่วงของค่าใช้จ่ายพิเศษ (generate ทั้งรอบใช้วันเริ่ม/สิ้นสุดรอบ, preview/batch/regenerate ใช้
    // เดือนปฏิทิน) ดู docs/fix/architecture/phase5b-billing-room-boundary.md
    public async fetchGenerationData(
        workSpaceId: string,
        rooms: { id: string; baseRent: number }[],
        period: BillingGenerationPeriod,
    ): Promise<BillingGenerationData> {
        if (rooms.length === 0) {
            return {rooms: [], commonExpenses: []};
        }
        const ym = `${period.year}-${String(period.month).padStart(2, '0')}`;
        const roomId = {in: rooms.map((room) => room.id)};

        // meterReading เป็นตารางของ server/meter — ผู้เรียกดึงเองผ่าน IMeterReadingRepository.findByCycle() แล้ว merge ด้วย
        // mergeMeterReadingsIntoRooms() ดู docs/fix/billing/generation-and-revise-integrity.md Fix 2
        const [commonExpenses, subscriptions, adjustments, specialCharges, deferredSpecialCharges] = await Promise.all([
            this.client.commonExpense.findMany({
                where: {workSpaceId, isActive: true, deletedAt: null},
            }),
            this.client.roomSubscription.findMany({
                where: {workSpaceId, roomId, isActive: true, deletedAt: null},
            }),
            this.client.adjustment.findMany({
                where: {workSpaceId, roomId, isActive: true, deletedAt: null, startMonth: {lte: ym}, endMonth: {gte: ym}},
            }),
            this.client.specialCharge.findMany({
                where: {workSpaceId, roomId, isActive: true, deletedAt: null, occurredAt: {gte: period.from, lt: period.to}},
            }),
            this.fetchDeferredSpecialCharges(workSpaceId, roomId, period.from),
        ]);

        const byRoom = <T extends { roomId: string }>(rows: T[]) => {
            const grouped = new Map<string, T[]>();
            for (const row of rows) grouped.set(row.roomId, [...(grouped.get(row.roomId) ?? []), row]);
            return (id: string) => grouped.get(id) ?? [];
        };
        const subscriptionsOf = byRoom(subscriptions);
        const adjustmentsOf = byRoom(adjustments);
        const specialChargesOf = byRoom(specialCharges);
        const deferredOf = byRoom(deferredSpecialCharges);

        return {
            rooms: rooms.map((room) => ({
                roomId: room.id,
                baseRent: room.baseRent,
                meterReadings: [],
                subscriptions: subscriptionsOf(room.id).map((s) => ({id: s.id, name: s.name, amount: s.amount.toNumber()})),
                adjustments: adjustmentsOf(room.id).map((a) => ({
                    id: a.id,
                    name: a.name,
                    amount: a.amount.toNumber(),
                    type: a.type,
                })),
                specialCharges: [
                    ...specialChargesOf(room.id).map((c) => ({id: c.id, description: c.description, amount: c.amount.toNumber()})),
                    ...deferredOf(room.id).map(({roomId: _roomId, ...charge}) => charge),
                ],
            })),
            commonExpenses: commonExpenses.map((e) => ({
                id: e.id,
                name: e.name,
                amount: e.amount.toNumber(),
                method: e.method,
            })),
        };
    }

    public async persistGeneration(workSpaceId: string, startDate: Date, endDate: Date, dueDate: Date, cycleMonth: number, cycleYear: number, invoices: ComputedInvoiceData[], actorId: string): Promise<BillingCycleEntity | null> {
        const totalAmount = roundMoney(invoices.reduce((sum, invoice) => sum + invoice.grandTotal, 0), 0);

        const billingCycleId = await this.client.$transaction(async (tx) => {
            const cycle = await tx.billingCycle.create({
                data: {workSpaceId, startDate, endDate, dueDate, cycleMonth, cycleYear, status: 'DRAFT', totalAmount, actorId},
            });
            await tx.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId: cycle.id, action: 'GENERATE', actorId},
            });

            await this.persistInvoicesBatch(tx, workSpaceId, cycle.id, specialChargeDateOfCycle(cycleMonth, cycleYear), invoices, actorId);

            return cycle.id;
        });

        // ไม่ throw ที่นี่ — คืน null ให้ orchestrator ตัดสินใจว่าจะ throw DomainError อะไร (ดู
        // docs/fix/billing/batch-invoice-persist-writes.md)
        return this.detail(billingCycleId, workSpaceId);
    }

    // BR-60 — key ของรอบคือ (หอ, เดือน, ปี) บังคับซ้ำที่ partial unique index "BillingCycle_workSpaceId_month_live_key"
    // (prisma/migrations/20261027120000_billing_cycle_month_unique) — คำขอพร้อมกันที่ผ่าน findFirst มาด้วยกัน ตัวที่แพ้จะชน P2002
    // แล้วอ่านรอบของตัวที่ชนะกลับมาใช้ จึงไม่เกิด 2 รอบในเดือนเดียวกัน
    public async findOrCreateForMonth(workSpaceId: string, cycleMonth: number, cycleYear: number, period: { startDate: Date; endDate: Date; dueDate: Date }, actorId: string): Promise<BillingCycleEntity> {
        const findLive = () => this.client.billingCycle.findFirst({where: {workSpaceId, cycleMonth, cycleYear, deletedAt: null}});
        const existing = await findLive();
        if (existing) return this.toDomain(existing);
        try {
            const created = await this.client.billingCycle.create({
                data: {workSpaceId, ...period, cycleMonth, cycleYear, status: 'DRAFT', totalAmount: 0, actorId},
            });
            return this.toDomain(created);
        } catch (error) {
            if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
            const winner = await findLive();
            if (!winner) throw error;
            return this.toDomain(winner);
        }
    }

    public async appendInvoicesToCycle(cycleId: string, workSpaceId: string, invoices: ComputedInvoiceData[], actorId: string, eventAction: 'INVOICE_BATCH_CREATE' | 'INVOICE_REGENERATE'): Promise<BillingCycleEntity | null> {
        await this.client.$transaction(async (tx) => {
            const cycle = await tx.billingCycle.findFirstOrThrow({
                where: {id: cycleId, workSpaceId, deletedAt: null},
                select: {cycleMonth: true, cycleYear: true},
            });

            const createdInvoices = await this.persistInvoicesBatch(tx, workSpaceId, cycleId,
                specialChargeDateOfCycle(cycle.cycleMonth, cycle.cycleYear), invoices, actorId);

            if (createdInvoices.length > 0) {
                await tx.billingCycleEvent.createMany({
                    data: createdInvoices.map((invoice) => ({
                        workSpaceId,
                        billingCycleId: cycleId,
                        invoiceId: invoice.id,
                        action: eventAction,
                        actorId,
                    })),
                });
            }

            const totals = await tx.invoice.aggregate({
                where: {billingCycleId: cycleId, deletedAt: null},
                _sum: {grandTotal: true},
            });
            const totalAmount = roundMoney(totals._sum.grandTotal?.toNumber() ?? 0, 0);
            await tx.billingCycle.update({where: {id: cycleId}, data: {totalAmount}});
        });

        // ไม่ throw ที่นี่ — คืน null ให้ orchestrator ตัดสินใจว่าจะ throw DomainError อะไร (ดู
        // docs/fix/billing/batch-invoice-persist-writes.md)
        return this.detail(cycleId, workSpaceId);
    }

    public async replaceDraftInvoices(cycleId: string, workSpaceId: string, replacements: { invoiceId: string; expected: ComputedInvoiceData }[], actorId: string): Promise<BillingCycleEntity | null> {
        if (replacements.length === 0) return this.detail(cycleId, workSpaceId);
        const invoiceIds = replacements.map((r) => r.invoiceId);
        try {
            await this.client.$transaction(async (tx) => {
                const cycle = await tx.billingCycle.findFirstOrThrow({
                    where: {id: cycleId, workSpaceId, deletedAt: null},
                    select: {cycleMonth: true, cycleYear: true},
                });
                // เงื่อนไข DRAFT อยู่ใน where ของการเขียนเอง — บิลที่ถูกเผยแพร่แทรกเข้ามาทำให้ count ไม่ครบ → rollback ทั้งหมด
                const old = await tx.invoice.findMany({
                    where: {id: {in: invoiceIds}, billingCycleId: cycleId, status: 'DRAFT', deletedAt: null},
                    select: {id: true, roomId: true},
                });
                if (old.length !== invoiceIds.length) throw new DraftReplaceConflict();
                const {count} = await tx.invoice.updateMany({
                    where: {id: {in: invoiceIds}, billingCycleId: cycleId, status: 'DRAFT', deletedAt: null},
                    data: {deletedAt: new Date()},
                });
                if (count !== invoiceIds.length) throw new DraftReplaceConflict();

                const created = await this.persistInvoicesBatch(tx, workSpaceId, cycleId, specialChargeDateOfCycle(cycle.cycleMonth, cycle.cycleYear),
                    replacements.map((r) => r.expected), actorId);
                const newIdByRoom = new Map(created.map((invoice) => [invoice.roomId, invoice.id]));

                // บิลใหม่ = ผลคำนวณใหม่จากต้นทางล้วนๆ ไม่ยกแถวใดของบิลเก่ามา (Edit Invoice ใช้กับบิลร่างไม่ได้ —
                // docs/fix/billing/draft-removals-and-charge-month.md Rule A1)
                const metadata = {reason: 'STALE_DRAFT'};
                await tx.billingCycleEvent.createMany({
                    data: [
                        ...old.map((invoice) => ({
                            workSpaceId, billingCycleId: cycleId, invoiceId: invoice.id, action: 'INVOICE_CANCEL' as const, actorId, metadata,
                        })),
                        ...old.map((invoice) => ({
                            workSpaceId, billingCycleId: cycleId, invoiceId: newIdByRoom.get(invoice.roomId)!, action: 'INVOICE_REGENERATE' as const,
                            actorId, metadata: {...metadata, replacesInvoiceId: invoice.id},
                        })),
                    ],
                });

                const totals = await tx.invoice.aggregate({
                    where: {billingCycleId: cycleId, deletedAt: null},
                    _sum: {grandTotal: true},
                });
                await tx.billingCycle.update({
                    where: {id: cycleId},
                    data: {totalAmount: roundMoney(totals._sum.grandTotal?.toNumber() ?? 0, 0)},
                });
            });
        } catch (error) {
            if (error instanceof DraftReplaceConflict) return null;
            throw error;
        }
        return this.detail(cycleId, workSpaceId);
    }

    public async list(request: RequestListBillingCycleCommand): Promise<IResponseListBillingCycle> {
        const {filter, skip, take} = request;
        const whereCondition: Prisma.BillingCycleWhereInput = {
            workSpaceId: filter.workSpaceId,
            ...(filter.startDate ? {startDate: {gte: filter.startDate}} : {}),
            status: filter.status,
            deletedAt: null,
        };
        const total = await this.client.billingCycle.count({
            where: whereCondition,
        });
        const data = await this.client.billingCycle.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {startDate: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item).toJSON())};
    }

    public async detail(id: string, workSpaceId: string): Promise<BillingCycleEntity | null> {
        const cycle = await this.client.billingCycle.findFirst({
            where: {id, workSpaceId, deletedAt: null},
            include:
                {
                    invoices: {
                        where: {deletedAt: null},
                        include: {
                            items: {
                                where: {
                                    isActive: true,
                                    deletedAt: null,
                                }
                            }
                        }
                    }
                },
        });
        return cycle ? this.toDomain(cycle) : null;
    }

    public async softDelete(id: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null> {
        // ลบได้เฉพาะรอบร่างที่ทุกบิลยังเป็นร่าง — เงื่อนไขอยู่ใน where ของการเขียนเอง กันบิลที่ถูกเผยแพร่แทรกเข้ามา
        // ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule A
        return this.client.$transaction(async (tx) => {
            const {count} = await tx.billingCycle.updateMany({
                where: {
                    id, workSpaceId, deletedAt: null, status: 'DRAFT',
                    invoices: {none: {deletedAt: null, status: {not: 'DRAFT'}}},
                },
                data: {deletedAt: new Date()},
            });
            if (count === 0) return null;
            await tx.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId: id, action: 'DELETE', actorId},
            });
            return this.toDomain(await tx.billingCycle.findUniqueOrThrow({where: {id}}));
        });
    }

    public async publish(id: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null> {
        // เช็คว่า cycle นี้เป็นของ workSpaceId นี้จริงก่อน — ป้องกันไม่ให้ผู้ใช้ tenant หนึ่ง publish
        // billing cycle ของอีก tenant ได้ด้วยการเดา id (เหมือน pattern ใน softDelete() ด้านบน)
        const existing = await this.client.billingCycle.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }

        await this.client.$transaction(async (tx) => {
            await tx.billingCycle.update({
                where: {id},
                data: {status: 'PUBLISHED'},
            });
            await tx.invoice.updateMany({
                where: {billingCycleId: id, deletedAt: null},
                data: {status: 'PUBLISHED'},
            });
            await tx.billingCycleEvent.create({
                data: {workSpaceId, billingCycleId: id, action: 'PUBLISH', actorId},
            });
        });

        return this.detail(id, workSpaceId);
    }

    public async markAllWithStatus(id: string, status: string, workSpaceId: string, actorId: string): Promise<BillingCycleEntity | null> {
        // เช็คว่า cycle นี้เป็นของ workSpaceId นี้จริงก่อน — ป้องกันไม่ให้ผู้ใช้ tenant หนึ่ง mark สถานะ
        // billing cycle ของอีก tenant ได้ด้วยการเดา id (เหมือน pattern ใน softDelete() ด้านบน)
        const existing = await this.client.billingCycle.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }

        await this.client.$transaction(async (tx) => {
            await tx.billingCycle.update({
                where: {id},
                data: {status: status as 'DRAFT' | 'PUBLISHED' | 'PAID'},
            });
            // เปลี่ยนเฉพาะบิลที่เผยแพร่แล้ว — บิลร่างในรอบที่เผยแพร่แล้ว (ห้องตกหล่น) ต้องผ่านการเผยแพร่เองก่อน
            // (ชั้นที่สองหลัง BillingCycleHasDraftError) ดู docs/fix/billing/rate-change-flow.md Rule F
            await tx.invoice.updateMany({
                where: {billingCycleId: id, deletedAt: null, status: 'PUBLISHED'},
                data: {status: status as 'DRAFT' | 'PUBLISHED' | 'PAID'},
            });
            // MARK_PAID เป็น action เดียวที่มีความหมายสำหรับ method นี้ (ผู้เรียกทุกที่ในระบบส่ง status: 'PAID' เท่านั้น)
            if (status === 'PAID') {
                await tx.billingCycleEvent.create({
                    data: {workSpaceId, billingCycleId: id, action: 'MARK_PAID', actorId},
                });
            }
        });

        return this.detail(id, workSpaceId);
    }

    // รอบล่าสุดที่อยู่ก่อน (cycleYear, cycleMonth) ทุกสถานะ — เดิมดูแค่ PAID ทำให้เดือนเดียวกันได้วันต่างกันตามว่ารอบไหนจ่ายแล้ว (BR-60)
    public async findPreviousCycle(workSpaceId: string, month: number, year: number): Promise<BillingCycleEntity | null> {
        const res = await this.client.billingCycle.findFirst({
            where: {
                workSpaceId,
                deletedAt: null,
                OR: [{cycleYear: {lt: year}}, {cycleYear: year, cycleMonth: {lt: month}}],
            },
            orderBy: [{cycleYear: 'desc'}, {cycleMonth: 'desc'}],
        });
        if (!res) return null;
        return this.toDomain(res);
    }

    public async existsPaidCycle(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean> {
        const count = await this.client.billingCycle.count({
            where: {workSpaceId, cycleMonth, cycleYear, status: 'PAID', deletedAt: null},
        });
        return count > 0;
    }

    public async existsAnyBillingCycle(workSpaceId: string): Promise<boolean> {
        const count = await this.client.billingCycle.count({
            where: {workSpaceId, deletedAt: null},
        });
        return count > 0;
    }

    // รอบที่ "ล็อกค่าตั้ง" แล้ว = เผยแพร่ทั้งรอบ หรือมีบิลที่เผยแพร่ทีละห้องอย่างน้อย 1 ใบ — รอบที่ยังเป็นร่างล้วนแก้ค่าตั้งได้
    // (แล้วลบบิลร่าง + สร้างใหม่) ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule H
    private static readonly lockedCycleWhere = {
        OR: [
            {status: {not: 'DRAFT'}},
            {invoices: {some: {deletedAt: null, status: {not: 'DRAFT'}}}},
        ],
    } satisfies Prisma.BillingCycleWhereInput;

    public async findLatestCycleMonthInPeriod(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null> {
        const cycles = await this.client.billingCycle.findMany({
            where: {workSpaceId, deletedAt: null, ...BillingCyclePrismaRepository.lockedCycleWhere},
            select: {cycleMonth: true, cycleYear: true},
        });
        const matches = cycles
            .map((c) => `${c.cycleYear}-${String(c.cycleMonth).padStart(2, '0')}`)
            .filter((ym) => ym >= startMonth && ym <= endMonth);
        if (matches.length === 0) return null;
        return matches.sort().at(-1)!;
    }

    public async isMonthLocked(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean> {
        const count = await this.client.billingCycle.count({
            where: {workSpaceId, cycleMonth, cycleYear, deletedAt: null, ...BillingCyclePrismaRepository.lockedCycleWhere},
        });
        return count > 0;
    }

    public async findCycleStatus(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<'DRAFT' | 'PUBLISHED' | 'PAID' | null> {
        const cycle = await this.client.billingCycle.findFirst({
            where: {workSpaceId, cycleMonth, cycleYear, deletedAt: null},
            select: {status: true},
        });
        return cycle?.status ?? null;
    }

    public async findCycleInfoByInvoiceId(invoiceId: string, workSpaceId: string): Promise<{cycleMonth: string} | null> {
        const invoice = await this.client.invoice.findFirst({
            where: {id: invoiceId, deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
            select: {cycle: {select: {cycleMonth: true, cycleYear: true}}},
        });
        if (!invoice?.cycle) return null;
        return {
            cycleMonth: `${invoice.cycle.cycleYear}-${String(invoice.cycle.cycleMonth).padStart(2, '0')}`,
        };
    }

    public async updateBillingCycle(
        workSpaceId: string,
        items: { roomId: string; name: string; amount: number; category: string; sourceId: string | null }[],
        cycleMonth: number,
        cycleYear: number,
        actorId: string,
    ): Promise<BillingCycleEntity | null> {
        const cycle = await this.client.billingCycle.findFirst({
            where: {workSpaceId, cycleMonth, cycleYear, status: {in: ['DRAFT', 'PUBLISHED']}, deletedAt: null},
        });
        if (!cycle) return null;

        await this.client.$transaction(async (tx) => {
            for (const item of items) {
                const invoice = await tx.invoice.findFirst({
                    where: {billingCycleId: cycle.id, roomId: item.roomId, deletedAt: null},
                });
                if (!invoice) continue;

                const existingItem = await tx.invoiceItem.findFirst({
                    where: {invoiceId: invoice.id, name: item.name, isActive: true},
                });
                if (existingItem) {
                    await tx.invoiceItem.update({
                        where: {id: existingItem.id},
                        data: {isActive: false},
                    });
                    await tx.invoiceItem.create({
                        data: {
                            invoiceId: invoice.id,
                            name: item.name,
                            amount: item.amount,
                            category: item.category as ItemCategory,
                            sourceId: item.sourceId,
                            isActive: true,
                            reason: REASON_CORRECTION,
                            referenceId: existingItem.id,
                            actorId,
                        },
                    });
                } else {
                    await tx.invoiceItem.create({
                        data: {
                            invoiceId: invoice.id,
                            name: item.name,
                            amount: item.amount,
                            category: item.category as ItemCategory,
                            sourceId: item.sourceId,
                            isActive: true,
                            reason: 'บันทึกประจำเดือน',
                            actorId,
                        },
                    });
                }

                const invoiceItems = await tx.invoiceItem.findMany({
                    where: {invoiceId: invoice.id, isActive: true},
                });
                // ยอดชำระปัดลงเป็นบาทเต็ม ดู docs/fix/billing/floor-invoice-total.md
                const grandTotal = floorBaht(invoiceItems.reduce((sum, i) => sum + i.amount.toNumber(), 0));
                await tx.invoice.update({where: {id: invoice.id}, data: {grandTotal}});
            }

            const allInvoices = await tx.invoice.findMany({
                where: {billingCycleId: cycle.id, deletedAt: null},
            });
            const totalAmount = roundMoney(allInvoices.reduce((sum, inv) => sum + inv.grandTotal.toNumber(), 0), 0);
            await tx.billingCycle.update({where: {id: cycle.id}, data: {totalAmount}});
        });

        return this.detail(cycle.id, workSpaceId);
    }

    // item.deferredSourceId มีค่า = ต้องสร้าง SpecialCharge ใหม่จริงๆ ก่อน (referenceId ชี้กลับไปแถว deferred เดิม,
    // reason: REASON_CARRIED_OVER) แล้วค่อยใช้ id ใหม่นั้นเป็น InvoiceItem.sourceId — เพราะแถว deferred เดิม
    // occurredAt ยังชี้เดือนก่อนหน้า ใช้ reactivate เฉยๆ ไม่ได้ (จะไม่ถูกเลือกใน generation query ของ cycle นี้ และ
    // ทำให้ locked-check ของ P1.1 สับสนระหว่างสอง cycle ที่ทับซ้อนกัน) ดู
    // docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.2 — แถวใหม่ลงวันที่ chargeDate (ในเดือนของรอบ ไม่ใช่วันเริ่มรอบ)
    // ให้ลบบิลร่างแล้วสร้างใหม่ยังอ่านเจอ ดู docs/fix/billing/special-charge-cycle-date.md
    //
    // Batch เดียวสำหรับทั้ง batch ของ invoices (ไม่ใช่ต่อห้อง) — persistGeneration/appendInvoicesToCycle ใช้
    // ร่วมกัน เดิน invoice+item ทุกแถวในหน่วยความจำก่อน (ไม่มี await ต่อแถว) แล้วค่อยยิง createManyAndReturn/
    // createMany เป็นคำสั่งเดียวต่อ entity แทนการ create ทีละแถวในลูป (ดู
    // docs/fix/billing/batch-invoice-persist-writes.md) — คืน invoice ที่สร้างแล้ว (id/roomId) ให้ผู้เรียก
    // เอาไปสร้าง BillingCycleEvent ต่อได้ (persistGeneration ไม่ต้องใช้, appendInvoicesToCycle ใช้)
    private async persistInvoicesBatch(
        tx: ITransactionClient,
        workSpaceId: string,
        billingCycleId: string,
        chargeDate: Date,
        invoices: ComputedInvoiceData[],
        actorId: string,
    ): Promise<{ id: string; roomId: string }[]> {
        const deferredIdMap = await this.persistDeferredCarryOvers(tx, workSpaceId, invoices, chargeDate);

        if (invoices.length === 0) return [];

        const invoiceInputs: Prisma.InvoiceCreateManyInput[] = invoices.map((invoice) => ({
            billingCycleId,
            roomId: invoice.roomId,
            grandTotal: invoice.grandTotal,
            status: 'DRAFT',
            actorId,
        }));
        const createdInvoices = await tx.invoice.createManyAndReturn({data: invoiceInputs});
        const invoiceIdByRoom = new Map(createdInvoices.map((invoice) => [invoice.roomId, invoice.id]));

        const itemInputs: Prisma.InvoiceItemCreateManyInput[] = invoices.flatMap((invoice) => {
            const invoiceId = invoiceIdByRoom.get(invoice.roomId)!;
            return this.buildInvoiceItemInputsForRoom(invoice.items, deferredIdMap, actorId)
                .map((item) => ({...item, invoiceId}));
        });
        if (itemInputs.length > 0) {
            await tx.invoiceItem.createMany({data: itemInputs});
        }

        return createdInvoices.map((invoice) => ({id: invoice.id, roomId: invoice.roomId}));
    }

    // สร้าง SpecialCharge แถวใหม่ (carry-over) ให้ item ที่มี deferredSourceId ทุกแถวในทั้ง batch เป็นคำสั่งเดียว
    // แล้วคืน map ไว้ให้ buildInvoiceItemInputsForRoom() แทน sourceId — key ด้วย referenceId (ค่า
    // deferredSourceId เดิม) ไม่อิง order ที่ createManyAndReturn คืนมา เพราะไม่มีการรับประกันจาก Prisma
    private async persistDeferredCarryOvers(
        tx: ITransactionClient,
        workSpaceId: string,
        invoices: ComputedInvoiceData[],
        chargeDate: Date,
    ): Promise<Map<string, string>> {
        const inputs: Prisma.SpecialChargeCreateManyInput[] = invoices.flatMap((invoice) =>
            invoice.items
                .filter((item) => item.deferredSourceId)
                .map((item) => ({
                    roomId: invoice.roomId,
                    workSpaceId,
                    description: item.name,
                    amount: item.amount,
                    isPaid: false,
                    occurredAt: chargeDate,
                    isActive: true,
                    reason: REASON_CARRIED_OVER,
                    referenceId: item.deferredSourceId,
                }))
        );
        if (inputs.length === 0) return new Map();

        const created = await tx.specialCharge.createManyAndReturn({data: inputs});
        return new Map(created.map((charge) => [charge.referenceId!, charge.id]));
    }

    private buildInvoiceItemInputsForRoom(
        items: ComputedInvoiceData['items'],
        deferredIdMap: Map<string, string>,
        actorId: string,
    ): Omit<Prisma.InvoiceItemCreateManyInput, 'invoiceId'>[] {
        return items.map((item) => ({
            name: item.name,
            amount: item.amount,
            category: item.category,
            // item.deferredSourceId ทุกแถวต้องมีคู่ใน deferredIdMap เสมอ เพราะ persistDeferredCarryOvers()
            // สร้าง SpecialCharge ให้ทุก item ที่มี deferredSourceId ในเรียกครั้งเดียวกันนี้แล้วก่อนหน้า
            sourceId: item.deferredSourceId ? deferredIdMap.get(item.deferredSourceId)! : (item.sourceId ?? null),
            isActive: item.isActive ?? true,
            reason: item.reason ?? 'บันทึกประจำเดือน',
            referenceId: item.referenceId ?? null,
            actorId,
        }));
    }

    // deferred carry candidate: SpecialCharge ที่ถูก defer จากงวดก่อน (isActive:false, reason:REASON_DEFERRED)
    // ที่ยังไม่เคยถูก carry มาก่อน — dedupe ด้วย pattern เดียวกับ specialCharge.repository.list() (แถวที่มีแถวใหม่กว่า
    // referenceId ชี้มาหาแล้ว ถือว่า carry ไปแล้ว ไม่ต้องหยิบซ้ำ) ดู
    // docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.2
    private async fetchDeferredSpecialCharges(
        workSpaceId: string,
        roomId: { in: string[] },
        // ยกได้เฉพาะเดือนหลังวันที่ของแถวเอง — แถวที่เลื่อนจากบิล ต.ค. ลงวันที่ใน ต.ค. → สร้างบิล ต.ค. ใหม่ไม่ยกกลับเข้า ต.ค.
        // docs/fix/billing/draft-removals-and-charge-month.md Rule A2
        before: Date,
    ): Promise<{ roomId: string; id: string; description: string; amount: number; deferredSourceId: string }[]> {
        // ใช้ workSpaceId ของ SpecialCharge เองแทน room.workSpaceId (ค่าเดียวกัน — carry อยู่ในห้องเดิมเสมอ) และอ่านครั้งเดียวต่อรอบ
        // ไม่ใช่ต่อห้อง (phase 5b)
        const [referenced, deferred] = await Promise.all([
            this.client.specialCharge.findMany({
                where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
                select: {referenceId: true},
            }),
            this.client.specialCharge.findMany({
                where: {workSpaceId, roomId, isActive: false, isPaid: false, reason: REASON_DEFERRED, deletedAt: null, occurredAt: {lt: before}},
            }),
        ]);
        const carried = new Set(referenced.map((row) => row.referenceId).filter(Boolean));

        return deferred.filter((charge) => !carried.has(charge.id)).map((charge) => ({
            roomId: charge.roomId,
            id: charge.id,
            description: charge.description,
            amount: charge.amount.toNumber(),
            deferredSourceId: charge.id,
        }));
    }

    private toDomain(prismaData: BillingCycleWithInvoices): BillingCycleEntity {
        const invoices: InvoiceProps[] | undefined = prismaData.invoices?.map((invoice) => ({
            id: invoice.id,
            billingCycleId: invoice.billingCycleId,
            roomId: invoice.roomId,
            grandTotal: invoice.grandTotal.toNumber(),
            status: invoice.status,
            items: invoice.items.map((item): InvoiceItemProps => ({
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
            actorId: invoice.actorId,
            createdAt: invoice.createdAt,
            updatedAt: invoice.updatedAt,
            deletedAt: invoice.deletedAt,
        }));

        return BillingCycleEntity.create({
            id: prismaData.id,
            workSpaceId: prismaData.workSpaceId,
            startDate: prismaData.startDate,
            endDate: prismaData.endDate,
            dueDate: prismaData.dueDate,
            cycleMonth: prismaData.cycleMonth,
            cycleYear: prismaData.cycleYear,
            status: prismaData.status,
            totalAmount: prismaData.totalAmount.toNumber(),
            invoices,
            actorId: prismaData.actorId,
            createdAt: prismaData.createdAt,
            updatedAt: prismaData.updatedAt,
            deletedAt: prismaData.deletedAt,
        });
    }
}
