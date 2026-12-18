import {ITransactionClient, MeterReading, Prisma, PrismaClient, UtilityType} from "@/server/share/libs/prisma";
import {MeterRecordEntity, MeterRecordUtilityType} from "@/server/meter/domain/entities/meterRecord.entity";
import {
    IMeterRecordRepository,
    MeterChainNeighbourMap,
    MeterChainReading,
    meterChainKey,
    MeterRecordRevisionSource,
} from "@/server/meter/domain/repositories/meterRecord.repository";
import {IResponseListMeterRecord, RequestListMeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";

type PrismaClientLike = PrismaClient | ITransactionClient;

const REASON_CORRECTION = 'แก้ไขข้อมูล';
const REASON_ADDED = 'เพิ่มรายการผ่านหน้าบิล';

export class MeterRecordPrismaRepository implements IMeterRecordRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async create(data: MeterRecordEntity): Promise<MeterRecordEntity | null> {
        const created = await this.client.meterReading.create({
            data: this.toPersistence(data),
        });
        return this.toDomain(created);
    }

    public async createManyMeterRecord(data: MeterRecordEntity[]): Promise<MeterRecordEntity[] | null> {
        if (data.length === 0) return null;
        const created = await this.client.meterReading.createManyAndReturn({
            data: data.map((entity) => this.toManyPersistence(entity)),
        });
        if (!created || created.length !== data.length) {
            return null;
        }
        return created.map((item) => this.toDomain(item));
    }

    // scope ด้วย workSpaceId ของตัวเอง + roomIds (ห้องที่ live จาก RoomPublicService) แทน join room — ค้นด้วยชื่อห้องถูกตัด
    // เพราะไม่มีผู้เรียกใช้ (phase 4, docs/fix/architecture/phase4-meter-boundary.md)
    public async list(request: RequestListMeterRecordCommand, roomIds: string[]): Promise<IResponseListMeterRecord> {
        const {filter, skip, take, search} = request;
        const searchAsType = Object.values(UtilityType).includes(search as any)
            ? (search as UtilityType)
            : undefined;
        const whereCondition: Prisma.MeterReadingWhereInput = {
            workSpaceId: filter.workSpaceId,
            roomId: {in: filter.roomId ? roomIds.filter((id) => id === filter.roomId) : roomIds},
            type: filter.type,
            cycleMonth: filter.cycleMonth,
            cycleYear: filter.cycleYear,
            deletedAt: null,
            AND: searchAsType ? [{type: searchAsType}] : undefined,
        };

        // count กับหน้าข้อมูลไม่ขึ้นต่อกัน — ยิงพร้อมกันชดเชย round trip ที่เพิ่มจากการอ่านห้องที่ live ก่อน (phase 4)
        const [total, data] = await Promise.all([
            this.client.meterReading.count({
                where: whereCondition,
            }),
            this.client.meterReading.findMany({
                where: whereCondition,
                skip,
                take,
                orderBy: [
                    {cycleYear: 'desc'},
                    {cycleMonth: 'desc'},
                    {createdAt: 'desc'},
                ],
            }),
        ]);
        const resEntity = data.map((item) => this.toDomain(item));
        return {total, data: resEntity};
    }

    async findExistByCycle(roomId: string, cycleMonth: number, cycleYear: number, type: string): Promise<boolean> {
        const existing = await this.client.meterReading.count({
            where: {
                roomId,
                cycleMonth,
                cycleYear,
                type: type as UtilityType,
                deletedAt: null,
            },
        });
        return existing > 0;
    }

    async deactivateByIds(ids: string[]): Promise<void> {
        if (ids.length === 0) return;
        await this.client.meterReading.updateMany({
            where: {id: {in: ids}},
            data: {isActive: false},
        });
    }

    // Now a first-class method of meter's own IMeterRecordRepository (not just a structural accident
    // for billing) — exposed cross-domain via MeterReadingPublicService, which also implements
    // billing's IMeterRecordReviseRepository contract (server/billing/domain/contracts/meterRecordRevise.repository.ts).
    // Only reachable through InvoiceItemReviseOrchestrator, which already hard-blocks when
    // Invoice.status === 'PAID' before calling this — that's the single guard point (see
    // plan-adjust-invoice.md "Safety Mechanisms"). This method stays pure meter-schema data access on
    // purpose: no cross-domain read here.
    async findLiveById(id: string, workSpaceId: string): Promise<MeterRecordRevisionSource | null> {
        const found = await this.client.meterReading.findFirst({where: {id, workSpaceId, deletedAt: null}});
        if (!found) return null;
        return {
            id: found.id,
            roomId: found.roomId,
            workSpaceId: found.workSpaceId,
            type: found.type,
            unitPrice: found.unitPrice.toNumber(),
            cycleMonth: found.cycleMonth,
            cycleYear: found.cycleYear,
            prevReading: found.prevReading.toNumber(),
            currReading: found.currReading.toNumber(),
            totalAmount: found.totalAmount.toNumber(),
        };
    }

    // เลขก่อนหน้า/ถัดไปของแต่ละห้อง/ประเภท — 2 query (distinct ต่อห้อง/ประเภท) ไม่ใช่ต่อห้อง ดู docs/fix/meter/meter-reading-correction.md
    async findChainNeighbours(workSpaceId: string, roomIds: string[], cycleMonth: number, cycleYear: number): Promise<MeterChainNeighbourMap> {
        const result: MeterChainNeighbourMap = new Map();
        if (roomIds.length === 0) return result;
        const scope = {workSpaceId, roomId: {in: roomIds}, isActive: true, deletedAt: null};
        const [previousRows, nextRows] = await Promise.all([
            this.client.meterReading.findMany({
                where: {...scope, OR: [{cycleYear: {lt: cycleYear}}, {cycleYear, cycleMonth: {lt: cycleMonth}}]},
                orderBy: [{cycleYear: 'desc'}, {cycleMonth: 'desc'}, {createdAt: 'desc'}],
                distinct: ['roomId', 'type'],
            }),
            this.client.meterReading.findMany({
                where: {...scope, OR: [{cycleYear: {gt: cycleYear}}, {cycleYear, cycleMonth: {gt: cycleMonth}}]},
                orderBy: [{cycleYear: 'asc'}, {cycleMonth: 'asc'}, {createdAt: 'desc'}],
                distinct: ['roomId', 'type'],
            }),
        ]);
        const entry = (row: MeterReading) => {
            const key = meterChainKey(row.roomId, row.type);
            if (!result.has(key)) result.set(key, {previous: null, next: null});
            return result.get(key)!;
        };
        for (const row of previousRows) entry(row).previous = this.toChainReading(row);
        for (const row of nextRows) entry(row).next = this.toChainReading(row);
        return result;
    }

    // existing มาจาก findLiveById และผ่านการตรวจห้องที่ orchestrator แล้ว — เมธอดนี้เขียนอย่างเดียว (phase 4)
    async reviseCorrection(existing: MeterRecordRevisionSource, command: {
        newPrevReading: number;
        newCurrReading: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const revisedEntity = MeterRecordEntity.create({
            roomId: existing.roomId,
            workSpaceId: existing.workSpaceId,
            type: existing.type,
            prevReading: command.newPrevReading,
            currReading: command.newCurrReading,
            unitPrice: existing.unitPrice,
            cycleMonth: existing.cycleMonth,
            cycleYear: existing.cycleYear,
            isActive: true,
            reason: REASON_CORRECTION,
            referenceId: existing.id,
            actorId: command.actorId,
        });

        const created = await this.client.meterReading.create({data: this.toPersistence(revisedEntity)});
        await this.client.meterReading.update({where: {id: existing.id}, data: {isActive: false}});

        return {sourceId: created.id, amount: created.totalAmount.toNumber()};
    }

    async createForInvoice(command: {
        roomId: string;
        type: MeterRecordUtilityType;
        prevReading: number;
        currReading: number;
        unitPrice: number;
        cycleMonth: number;
        cycleYear: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }> {
        const newEntity = MeterRecordEntity.create({
            roomId: command.roomId,
            workSpaceId: command.workSpaceId,
            type: command.type,
            prevReading: command.prevReading,
            currReading: command.currReading,
            unitPrice: command.unitPrice,
            cycleMonth: command.cycleMonth,
            cycleYear: command.cycleYear,
            isActive: true,
            reason: REASON_ADDED,
            referenceId: null,
            actorId: command.actorId,
        });

        const created = await this.client.meterReading.create({data: this.toPersistence(newEntity)});

        return {sourceId: created.id, amount: created.totalAmount.toNumber()};
    }

    async findLatestActiveCycle(workSpaceId: string, type: MeterRecordUtilityType): Promise<{ cycleMonth: number; cycleYear: number } | null> {
        const latest = await this.client.meterReading.findFirst({
            where: {workSpaceId, type, isActive: true, deletedAt: null},
            orderBy: [{cycleYear: 'desc'}, {cycleMonth: 'desc'}],
            select: {cycleMonth: true, cycleYear: true},
        });
        return latest ?? null;
    }

    async findActiveByCycleAndType(workSpaceId: string, type: MeterRecordUtilityType, cycleMonth: number, cycleYear: number): Promise<MeterRecordEntity[]> {
        const rows = await this.client.meterReading.findMany({
            where: {workSpaceId, type, cycleMonth, cycleYear, isActive: true, deletedAt: null},
        });
        return rows.map((row) => this.toDomain(row));
    }

    async findActiveByCycle(
        workSpaceId: string,
        cycleMonth: number,
        cycleYear: number,
    ): Promise<{ id: string; roomId: string; type: "ELECTRIC" | "WATER"; prevReading: number; currReading: number; totalAmount: number }[]> {
        const data = await this.client.meterReading.findMany({
            where: {
                cycleMonth,
                cycleYear,
                workSpaceId,
                isActive: true,
                deletedAt: null,
            },
            select: {id: true, roomId: true, type: true, prevReading: true, currReading: true, totalAmount: true},
        });
        return data.map((row) => ({
            id: row.id,
            roomId: row.roomId,
            type: row.type,
            prevReading: row.prevReading.toNumber(),
            currReading: row.currReading.toNumber(),
            totalAmount: row.totalAmount.toNumber(),
        }));
    }

    async findByCycle(workSpaceId: string, roomId: string[], cycleMonth: number, cycleYear: number): Promise<{
        id?: string;
        roomId: string;
        type: "ELECTRIC" | "WATER";
        prevReading: number;
        currReading: number;
        unitPrice: number;
        totalAmount?: number;
        cycleMonth: number;
        cycleYear: number;
        isActive?: boolean;
        reason: string;
        referenceId: string | null;
        createdAt?: Date;
        updatedAt?: Date;
        deletedAt?: Date | null;
    }[]> {
        const data = await this.client.meterReading.findMany({
            where: {
                workSpaceId,
                roomId: {
                    in: roomId
                },
                cycleMonth,
                cycleYear,
                isActive: true,
                deletedAt: null,
            },
            orderBy: {
                roomId: 'asc'
            }
        });
        const meterEntity = data.map((item) => this.toDomain(item));
        return meterEntity.map((item) => item.toJSON());
    }

    private toChainReading(row: MeterReading): MeterChainReading {
        return {
            id: row.id,
            roomId: row.roomId,
            workSpaceId: row.workSpaceId,
            type: row.type,
            prevReading: row.prevReading.toNumber(),
            currReading: row.currReading.toNumber(),
            unitPrice: row.unitPrice.toNumber(),
            totalAmount: row.totalAmount.toNumber(),
            cycleMonth: row.cycleMonth,
            cycleYear: row.cycleYear,
        };
    }

    private toDomain(prismaData: MeterReading): MeterRecordEntity {
        return MeterRecordEntity.create({
            ...prismaData,
            prevReading: prismaData.prevReading.toNumber(),
            currReading: prismaData.currReading.toNumber(),
            unitPrice: prismaData.unitPrice.toNumber(),
            totalAmount: prismaData.totalAmount.toNumber(),
            isActive: prismaData.isActive,
            reason: prismaData.reason,
            referenceId: prismaData.referenceId,
        });
    }

    private toPersistence(entity: MeterRecordEntity): Prisma.MeterReadingUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            roomId: data.roomId,
            workSpaceId: data.workSpaceId,
            type: data.type,
            prevReading: data.prevReading,
            currReading: data.currReading,
            unitPrice: data.unitPrice,
            totalAmount: data.totalAmount as number,
            cycleMonth: data.cycleMonth,
            cycleYear: data.cycleYear,
            isActive: data.isActive ?? false,
            reason: data.reason ?? '',
            referenceId: data.referenceId ?? null,
            actorId: data.actorId,
        };
    }

    private toManyPersistence(entity: MeterRecordEntity): Prisma.MeterReadingCreateManyInput {
        const data = entity.toJSON();
        return {
            id: data.id,
            roomId: data.roomId,
            workSpaceId: data.workSpaceId,
            type: data.type,
            prevReading: data.prevReading,
            currReading: data.currReading,
            unitPrice: data.unitPrice,
            totalAmount: data.totalAmount as number,
            cycleMonth: data.cycleMonth,
            cycleYear: data.cycleYear,
            isActive: data.isActive ?? false,
            reason: data.reason ?? '',
            referenceId: data.referenceId ?? null,
            actorId: data.actorId,
        };
    }
}
