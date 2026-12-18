import {
    IPlatformPaymentSettingRepository,
    PlatformPaymentSetting,
} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository";
import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {readPII, writePII} from "@/server/share/libs/crypto/piiField";

type PrismaClientLike = PrismaClient | ITransactionClient;

// แถวเดียวทั้งระบบ (APP-01) — docs/feature/launch/phase1-sales-launch.md § 2
const SETTING_ID = 'default';
const SELECT = {
    accountName: true, bankName: true, accountNumber: true, promptPayId: true, lineOaUrl: true,
    sellerBrandName: true, sellerLegalName: true, sellerAddress: true, sellerEmail: true, sellerLineId: true,
} as const;
// F5 — ชื่อบัญชี/เลขบัญชี/PromptPay เข้ารหัสใน DB, bankName/lineOaUrl คง plaintext ดู docs/fix/security/encrypt-remaining-pii-f5.md
// ผู้ขายบนใบเสร็จ: ชื่อ/ที่อยู่/อีเมล/LINE เข้ารหัส, ชื่อแบรนด์ plaintext docs/feature/tenant/plan-purchase-receipt.md
const TABLE = 'PlatformPaymentSetting';

export class PlatformPaymentSettingPrismaRepository implements IPlatformPaymentSettingRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async find(): Promise<PlatformPaymentSetting | null> {
        const row = await this.client.platformPaymentSetting.findUnique({where: {id: SETTING_ID}, select: SELECT});
        return row ? this.toDomain(row) : null;
    }

    public async save(setting: PlatformPaymentSetting, actorId: string): Promise<PlatformPaymentSetting> {
        const data = this.toPersistence(setting);
        const row = await this.client.platformPaymentSetting.upsert({
            where: {id: SETTING_ID},
            update: {...data, updatedBy: actorId},
            create: {id: SETTING_ID, ...data, updatedBy: actorId},
            select: SELECT,
        });
        return this.toDomain(row);
    }

    private toDomain(row: PlatformPaymentSetting): PlatformPaymentSetting {
        return {
            accountName: readPII(row.accountName, {table: TABLE, field: 'accountName'}),
            bankName: row.bankName,
            accountNumber: readPII(row.accountNumber, {table: TABLE, field: 'accountNumber'}),
            promptPayId: readPII(row.promptPayId, {table: TABLE, field: 'promptPayId'}),
            lineOaUrl: row.lineOaUrl,
            sellerBrandName: row.sellerBrandName,
            sellerLegalName: readPII(row.sellerLegalName, {table: TABLE, field: 'sellerLegalName'}),
            sellerAddress: readPII(row.sellerAddress, {table: TABLE, field: 'sellerAddress'}),
            sellerEmail: readPII(row.sellerEmail, {table: TABLE, field: 'sellerEmail'}),
            sellerLineId: readPII(row.sellerLineId, {table: TABLE, field: 'sellerLineId'}),
        };
    }

    private toPersistence(setting: PlatformPaymentSetting): PlatformPaymentSetting {
        return {
            accountName: writePII(setting.accountName),
            bankName: setting.bankName,
            accountNumber: writePII(setting.accountNumber),
            promptPayId: writePII(setting.promptPayId),
            lineOaUrl: setting.lineOaUrl,
            sellerBrandName: setting.sellerBrandName,
            sellerLegalName: writePII(setting.sellerLegalName),
            sellerAddress: writePII(setting.sellerAddress),
            sellerEmail: writePII(setting.sellerEmail),
            sellerLineId: writePII(setting.sellerLineId),
        };
    }
}
