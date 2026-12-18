import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IPaymentSetupSettingRepository} from "@/server/billing/domain/repositories/paymentSetupSetting.repository";

// K9-1 — แถวเดียวต่อ workspace (PK = workSpaceId) ไม่มีแถว = ไม่ได้ข้าม — แบบเดียวกับ CommonExpenseSettingPrismaRepository
export class PaymentSetupSettingPrismaRepository implements IPaymentSetupSettingRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async isSkipped(workSpaceId: string): Promise<boolean> {
        const setting = await this.client.paymentSetupSetting.findUnique({
            where: {workSpaceId},
            select: {skippedAt: true},
        });
        return !!setting?.skippedAt;
    }

    async markSkipped(workSpaceId: string, actorId?: string): Promise<void> {
        // update: {} — ข้ามซ้ำไม่ทับเวลา/ผู้ข้ามครั้งแรก
        await this.client.paymentSetupSetting.upsert({
            where: {workSpaceId},
            update: {},
            create: {workSpaceId, skippedAt: new Date(), skippedBy: actorId ?? null},
        });
    }
}
