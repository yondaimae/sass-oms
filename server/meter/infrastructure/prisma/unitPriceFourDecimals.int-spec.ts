import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {MeterRecordPrismaRepository} from './meterRecord.prisma.repository';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';
import {MeterRepriceableCountReadOrchestrator} from '@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.orchestrator';

// ราคาที่เลขมิเตอร์เก็บต้องเท่าอัตราเต็ม 4 ตำแหน่ง — เดิมคอลัมน์ Decimal(10,2) ตัด 4.7048 เหลือ 4.70 แล้ว correction
// หลังเผยแพร่คิดเงินจาก 4.70 (ขาด 1.98 บาท) ดู docs/fix/billing/unit-price-four-decimals.md Rule C / E
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace id สุ่ม ปี 2032 ไกลจากข้อมูล dev
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const marker = `itest-${Date.now().toString(36)}`;
const RATE = 4.7048;

const reading = (workSpaceId: string, currReading: number) => MeterRecordEntity.create({
    roomId: 'r1', workSpaceId, type: 'ELECTRIC', prevReading: 0, currReading, unitPrice: RATE,
    cycleMonth: 3, cycleYear: 2032, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: `${marker}-recorder`,
});

const recordOne = async (tx: ITransactionClient, workSpaceId: string, currReading: number) => {
    const [created] = (await new MeterRecordPrismaRepository(tx).createManyMeterRecord([reading(workSpaceId, currReading)]))!;
    return created;
};

describe.skipIf(!process.env.DATABASE_URL)('meter unit price with 4 decimals (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule C: keeps a 4-decimal unit price on the meter reading (4.7048 stays 4.7048)', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-c1`;
            const created = await recordOne(tx, ws, 412);

            const row = await tx.meterReading.findUniqueOrThrow({where: {id: created.id!}});
            expect(row.unitPrice.toNumber()).toBe(RATE);
            expect(row.totalAmount.toNumber()).toBe(1938.38);
        });
    });

    // regression ของยอดขาด — บิลเผยแพร่แล้ว แก้เลขผ่าน "แก้ไขบิล" = InvoiceItemReviseOrchestrator → meterReadingPublicService(tx)
    // .reviseCorrection() → repository ตัวนี้ (ทางเดิน UI เต็มอยู่ใน e2e/billing/unitPrice.e2e-spec.ts)
    it('Rule C: a correction after publish charges 412 units at 4.7048 = 1,938.38, not 4.70 = 1,936.40', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-c2`;
            const repo = new MeterRecordPrismaRepository(tx);
            const wrong = await recordOne(tx, ws, 400);

            const existing = await repo.findLiveById(wrong.id!, ws);
            const corrected = await repo.reviseCorrection(existing!, {newPrevReading: 0, newCurrReading: 412, actorId: `${marker}-owner`, workSpaceId: ws});

            expect(corrected.amount).toBe(1938.38);
            const row = await tx.meterReading.findUniqueOrThrow({where: {id: corrected.sourceId}});
            expect(row.unitPrice.toNumber()).toBe(RATE);
        });
    });

    it('Rule E: does not count a reading already at 4.7048 as needing a reprice to 4.7048', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-e1`;
            await recordOne(tx, ws, 412);

            const result = await new MeterRepriceableCountReadOrchestrator(new MeterRecordPrismaRepository(tx)).execute({
                workSpaceId: ws, type: 'ELECTRIC', cycleMonth: 3, cycleYear: 2032, newPrice: RATE, excludeRoomIds: [],
            });

            expect(result).toEqual({readingCount: 0, roomCount: 0});
        });
    });
});
