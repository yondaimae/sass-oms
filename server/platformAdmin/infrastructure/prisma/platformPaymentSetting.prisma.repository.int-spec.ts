import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {PlatformPaymentSettingPrismaRepository} from './platformPaymentSetting.prisma.repository';
import {isEncryptedPII} from '@/server/share/libs/crypto/piiCipher';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2 (Rule B)
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล (แถวจริงของ dev ถ้ามีจะกลับเป็นค่าเดิม)
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const SETTING = {
    accountName: 'itest บริษัท', bankName: 'itest ธนาคาร', accountNumber: '000-0-00000-0', promptPayId: '0800000000', lineOaUrl: null,
    sellerBrandName: 'CodeNormal', sellerLegalName: 'itest ผู้ขาย', sellerAddress: 'itest ที่อยู่', sellerEmail: 'itest@example.com', sellerLineId: '@itest',
};

describe.skipIf(!process.env.DATABASE_URL)('PlatformPaymentSettingPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule B: platform admin update takes effect on the next read without deploy or cache', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PlatformPaymentSettingPrismaRepository(tx);

            await repo.save(SETTING, ADMIN_ID);
            expect(await repo.find()).toEqual(SETTING);

            await repo.save({...SETTING, promptPayId: null, lineOaUrl: 'https://lin.ee/itest'}, ADMIN_ID);
            expect(await repo.find()).toEqual({...SETTING, promptPayId: null, lineOaUrl: 'https://lin.ee/itest'});
            expect(await tx.platformPaymentSetting.count()).toBe(1);
        });
    });

    // F5 Rule E/G — docs/fix/security/encrypt-remaining-pii-f5.md
    it('Rule E: stores the platform payment account fields encrypted and leaves bank name and LINE URL readable', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PlatformPaymentSettingPrismaRepository(tx);
            const withLine = {...SETTING, lineOaUrl: 'https://lin.ee/itest'};
            expect(await repo.save(withLine, ADMIN_ID)).toEqual(withLine);

            const raw = await tx.platformPaymentSetting.findUniqueOrThrow({where: {id: 'default'}});
            for (const field of ['accountName', 'accountNumber', 'promptPayId', 'sellerLegalName', 'sellerAddress', 'sellerEmail', 'sellerLineId'] as const) {
                expect(isEncryptedPII(raw[field]!), field).toBe(true);
            }
            expect(raw.bankName).toBe(SETTING.bankName);
            expect(raw.lineOaUrl).toBe('https://lin.ee/itest');
            expect(raw.sellerBrandName).toBe('CodeNormal');
        });
    });

    it('Rule G: reads a legacy plaintext setting (before backfill) unchanged', async () => {
        await inRolledBackTransaction(async (tx) => {
            await tx.platformPaymentSetting.upsert({
                where: {id: 'default'}, update: {...SETTING, updatedBy: ADMIN_ID}, create: {id: 'default', ...SETTING, updatedBy: ADMIN_ID},
            });
            expect(await new PlatformPaymentSettingPrismaRepository(tx).find()).toEqual(SETTING);
        });
    });
});
