import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {PaymentMethodPrismaRepository} from './paymentMethod.prisma.repository';
import {PaymentMethodEntity} from '@/server/billing/domain/entities/paymentMethod.entity';
import {isEncryptedPII} from '@/server/share/libs/crypto/piiCipher';

// Integration: ยิง dev DB จริง (DATABASE_URL) ใน transaction ที่ rollback ทุกข้อ — ดู docs/fix/billing/payment-method-qr-rules.md
const THAI_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';

class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('PaymentMethodPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('stores and reads back the bank QR payload', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const created = await repo.create(PaymentMethodEntity.create({
                workSpaceId, type: 'BANK_TRANSFER', label: 'itest ธนาคาร', bankName: 'itest', accountNumber: '0000000000',
                qrPayload: THAI_QR, isActive: true, sortOrder: 0,
            }));

            const found = await repo.findById(created!.id!, workSpaceId);
            expect(found?.qrPayload).toBe(THAI_QR);
        });
    });

    // F5 Rule E/G — docs/fix/security/encrypt-remaining-pii-f5.md
    it('Rule E: stores account name, account number, PromptPay id and QR payload encrypted and reads them back as plaintext', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const plain = {accountName: 'itest เจ้าของ', accountNumber: '111-2-33333-4', promptPayId: '0811111111', qrPayload: THAI_QR};
            const created = await repo.create(PaymentMethodEntity.create({
                workSpaceId, type: 'BANK_TRANSFER', label: 'itest ธนาคาร', bankName: 'itest bank', ...plain, isActive: true, sortOrder: 0,
            }));

            const raw = await tx.paymentMethod.findUniqueOrThrow({where: {id: created!.id!}});
            for (const field of Object.keys(plain) as (keyof typeof plain)[]) {
                expect(isEncryptedPII(raw[field] as string), field).toBe(true);
                expect(raw[field]).not.toContain(plain[field].slice(0, 6));
            }
            expect(raw.bankName).toBe('itest bank');
            expect(raw.label).toBe('itest ธนาคาร');

            const found = await repo.findById(created!.id!, workSpaceId);
            expect(found?.toJSON()).toMatchObject(plain);
            const listed = await repo.list({filter: {workSpaceId}, skip: 0, take: 10} as never);
            expect(listed.data[0]).toMatchObject(plain);
        });
    });

    it('Rule E: keeps empty optional fields as null rather than encrypting them', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const created = await repo.create(PaymentMethodEntity.create({
                workSpaceId, type: 'PROMPTPAY_QR', label: 'itest pp', promptPayId: '0811111111', isActive: true, sortOrder: 0,
            }));
            const raw = await tx.paymentMethod.findUniqueOrThrow({where: {id: created!.id!}});
            expect([raw.accountName, raw.accountNumber, raw.qrPayload]).toEqual([null, null, null]);
        });
    });

    it('Rule E: update re-encrypts changed values', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const created = await repo.create(PaymentMethodEntity.create({
                workSpaceId, type: 'PROMPTPAY_QR', label: 'itest pp', promptPayId: '0811111111', isActive: true, sortOrder: 0,
            }));
            await repo.update(PaymentMethodEntity.create({...created!.toJSON(), promptPayId: '0822222222'}));
            const raw = await tx.paymentMethod.findUniqueOrThrow({where: {id: created!.id!}});
            expect(isEncryptedPII(raw.promptPayId!)).toBe(true);
            expect((await repo.findById(created!.id!, workSpaceId))?.promptPayId).toBe('0822222222');
        });
    });

    it('Rule G: reads a legacy plaintext row (before backfill) unchanged', async () => {
        await inRolledBackTransaction(async (tx) => {
            const workSpaceId = `itest-${randomUUID()}`;
            const row = await tx.paymentMethod.create({data: {workSpaceId, type: 'PROMPTPAY_QR', label: 'itest legacy', promptPayId: '0833333333'}});
            const found = await new PaymentMethodPrismaRepository(tx).findById(row.id, workSpaceId);
            expect(found?.promptPayId).toBe('0833333333');
        });
    });

    // K9-1 — "เคยมี" (นับแถวที่ลบแล้ว) ใช้ตัดสินขั้นตั้งค่า, "ใช้งานอยู่" ใช้ตัดสินว่ามีข้อมูลรับเงิน (decision 6/7)
    it('Rule A3/A6: countEver includes soft-deleted and inactive rows; countActive counts only active, not-deleted rows', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            await tx.paymentMethod.createMany({data: [
                {workSpaceId, type: 'PROMPTPAY_QR', label: 'itest active', isActive: true},
                {workSpaceId, type: 'PROMPTPAY_QR', label: 'itest inactive', isActive: false},
                {workSpaceId, type: 'PROMPTPAY_QR', label: 'itest deleted', isActive: true, deletedAt: new Date()},
            ]});

            expect(await repo.countEverByWorkSpaceId(workSpaceId)).toBe(3);
            expect(await repo.countActiveByWorkSpaceId(workSpaceId)).toBe(1);
            expect(await repo.countByWorkSpaceId(workSpaceId)).toBe(2);
        });
    });

    it('Rule A3: a workspace whose only method was deleted still counts as having had one, with none active', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentMethodPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            await tx.paymentMethod.create({data: {workSpaceId, type: 'PROMPTPAY_QR', label: 'itest gone', deletedAt: new Date()}});

            expect(await repo.countEverByWorkSpaceId(workSpaceId)).toBe(1);
            expect(await repo.countActiveByWorkSpaceId(workSpaceId)).toBe(0);
        });
    });
});
