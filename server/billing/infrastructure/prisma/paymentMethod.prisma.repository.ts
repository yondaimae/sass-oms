import {ITransactionClient, PaymentMethod, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {PaymentMethodEntity, PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";
import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {
    IResponseListPaymentMethod,
    RequestListPaymentMethodCommand
} from "@/server/billing/applications/dto/paymentMethod.dto";

import {readPII, writePII} from "@/server/share/libs/crypto/piiField";

type PrismaClientLike = PrismaClient | ITransactionClient;
// F5 — เลขบัญชี/ชื่อบัญชี/PromptPay/QR payload เข้ารหัสใน DB, entity ถือ plaintext (ถอดที่นี่ที่เดียว ciphertext ไม่ออกจาก server)
// bankName/label คง plaintext ดู docs/fix/security/encrypt-remaining-pii-f5.md
const TABLE = 'PaymentMethod';

export class PaymentMethodPrismaRepository implements IPaymentMethodRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async create(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null> {
        const dataToSave = this.toPersistence(data);
        const created = await this.client.paymentMethod.create({data: dataToSave});
        return this.toDomain(created);
    }

    public async findById(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null> {
        const found = await this.client.paymentMethod.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        return found ? this.toDomain(found) : null;
    }

    public async list(request: RequestListPaymentMethodCommand): Promise<IResponseListPaymentMethod> {
        const {filter, skip, take} = request;
        const whereCondition: Prisma.PaymentMethodWhereInput = {
            ...filter,
            deletedAt: null,
        };
        const total = await this.client.paymentMethod.count({where: whereCondition});
        const data = await this.client.paymentMethod.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {sortOrder: 'asc'},
        });
        return {total, data: data.map((item) => this.toDomain(item).toJSON())};
    }

    public async update(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null> {
        // เช็คว่า payment method นี้เป็นของ workSpaceId นี้จริงก่อน — ป้องกันไม่ให้ผู้ใช้ tenant หนึ่งแก้ไข
        // payment method ของอีก tenant ได้ด้วยการเดา id (เหมือน pattern ใน softDelete() ด้านล่าง)
        const dataToSave = this.toPersistence(data);
        const existing = await this.client.paymentMethod.findFirst({
            where: {id: dataToSave.id, workSpaceId: dataToSave.workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        const updated = await this.client.paymentMethod.update({
            where: {id: dataToSave.id},
            data: dataToSave,
        });
        return this.toDomain(updated);
    }

    public async softDelete(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null> {
        const existing = await this.client.paymentMethod.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        if (!existing) return null;
        const deleted = await this.client.paymentMethod.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return this.toDomain(deleted);
    }

    public async countByWorkSpaceId(workSpaceId: string): Promise<number> {
        return this.client.paymentMethod.count({
            where: {workSpaceId, deletedAt: null},
        });
    }

    public async countEverByWorkSpaceId(workSpaceId: string): Promise<number> {
        return this.client.paymentMethod.count({where: {workSpaceId}});
    }

    public async countActiveByWorkSpaceId(workSpaceId: string): Promise<number> {
        return this.client.paymentMethod.count({where: {workSpaceId, deletedAt: null, isActive: true}});
    }

    private toDomain(prismaData: PaymentMethod): PaymentMethodEntity {
        const props: PaymentMethodProps = {
            id: prismaData.id,
            workSpaceId: prismaData.workSpaceId,
            type: prismaData.type,
            label: prismaData.label,
            qrImageUrl: prismaData.qrImageUrl,
            qrImagePath: prismaData.qrImagePath,
            qrImageBucket: prismaData.qrImageBucket,
            promptPayId: readPII(prismaData.promptPayId, {table: TABLE, field: 'promptPayId'}),
            qrPayload: readPII(prismaData.qrPayload, {table: TABLE, field: 'qrPayload'}),
            bankName: prismaData.bankName,
            accountName: readPII(prismaData.accountName, {table: TABLE, field: 'accountName'}),
            accountNumber: readPII(prismaData.accountNumber, {table: TABLE, field: 'accountNumber'}),
            isActive: prismaData.isActive,
            sortOrder: prismaData.sortOrder,
            createdAt: prismaData.createdAt,
            updatedAt: prismaData.updatedAt,
            deletedAt: prismaData.deletedAt,
        };
        return PaymentMethodEntity.create(props);
    }

    private toPersistence(entity: PaymentMethodEntity): Prisma.PaymentMethodUncheckedCreateInput {
        const data = entity.toJSON();
        return {
            id: data.id as string,
            workSpaceId: data.workSpaceId as string,
            type: data.type,
            label: data.label,
            qrImageUrl: data.qrImageUrl,
            qrImagePath: data.qrImagePath,
            qrImageBucket: data.qrImageBucket,
            promptPayId: writePII(data.promptPayId),
            qrPayload: writePII(data.qrPayload),
            bankName: data.bankName,
            accountName: writePII(data.accountName),
            accountNumber: writePII(data.accountNumber),
            isActive: data.isActive,
            sortOrder: data.sortOrder,
        };
    }
}
