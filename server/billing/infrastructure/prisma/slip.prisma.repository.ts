import {ITransactionClient, Prisma, PrismaClient, Slip} from "@/server/share/libs/prisma";
import {SlipEntity, SlipProps} from "@/server/billing/domain/entities/slip.entity";
import {ISlipRepository, SlipCreateData, SlipUpdateData} from "@/server/billing/domain/repositories/slip.repository";
import {IResponseListSlip, RequestListSlipCommand} from "@/server/billing/applications/dto/slip.dto";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class SlipPrismaRepository implements ISlipRepository {
    constructor(private readonly client: PrismaClientLike) {}

    public async create(data: SlipCreateData): Promise<SlipEntity> {
        const created = await this.client.slip.create({
            data: {
                invoiceId: data.invoiceId,
                amount: data.amount,
                paymentDate: data.paymentDate,
                slipUrl: data.slipUrl,
                note: data.note,
            },
        });
        return this.toDomain(created);
    }

    public async findById(id: string, workSpaceId: string): Promise<SlipEntity | null> {
        const slip = await this.client.slip.findFirst({
            where: {
                id,
                deletedAt: null,
                invoice: {deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
            },
        });
        return slip ? this.toDomain(slip) : null;
    }

    public async list(command: RequestListSlipCommand): Promise<IResponseListSlip> {
        const {filter, skip, take} = command;
        const whereCondition: Prisma.SlipWhereInput = {
            deletedAt: null,
            invoiceId: filter.invoiceId,
            invoice: {deletedAt: null, cycle: {workSpaceId: filter.workSpaceId, deletedAt: null}},
        };
        const total = await this.client.slip.count({where: whereCondition});
        const data = await this.client.slip.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        });
        return {total, data: data.map((item) => this.toDomain(item).toJSON())};
    }

    public async update(id: string, workSpaceId: string, data: SlipUpdateData): Promise<SlipEntity | null> {
        const existing = await this.client.slip.findFirst({
            where: {id, deletedAt: null, invoice: {deletedAt: null, cycle: {workSpaceId, deletedAt: null}}},
        });
        if (!existing) return null;
        const updated = await this.client.slip.update({
            where: {id},
            data: {
                ...(data.amount !== undefined && {amount: data.amount}),
                ...(data.paymentDate !== undefined && {paymentDate: data.paymentDate}),
                ...(data.note !== undefined && {note: data.note}),
                ...(data.slipUrl !== undefined && {slipUrl: data.slipUrl}),
            },
        });
        return this.toDomain(updated);
    }

    public async findLatestByInvoiceIds(invoiceIds: string[], workSpaceId: string): Promise<SlipEntity[]> {
        if (invoiceIds.length === 0) return [];
        const rows = await this.client.slip.findMany({
            where: {
                invoiceId: {in: invoiceIds},
                deletedAt: null,
                invoice: {deletedAt: null, cycle: {workSpaceId, deletedAt: null}},
            },
            orderBy: {createdAt: 'desc'},
            distinct: ['invoiceId'],
        });
        return rows.map((row) => this.toDomain(row));
    }

    public async softDelete(id: string, workSpaceId: string): Promise<SlipEntity | null> {
        const existing = await this.client.slip.findFirst({
            where: {id, deletedAt: null, invoice: {deletedAt: null, cycle: {workSpaceId, deletedAt: null}}},
        });
        if (!existing) return null;
        const deleted = await this.client.slip.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return this.toDomain(deleted);
    }

    private toDomain(prismaData: Slip): SlipEntity {
        const props: SlipProps = {
            id: prismaData.id,
            invoiceId: prismaData.invoiceId,
            amount: prismaData.amount.toNumber(),
            paymentDate: prismaData.paymentDate,
            slipUrl: prismaData.slipUrl,
            note: prismaData.note,
            createdAt: prismaData.createdAt,
            updatedAt: prismaData.updatedAt,
            deletedAt: prismaData.deletedAt,
        };
        return SlipEntity.create(props);
    }
}
