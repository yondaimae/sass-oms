import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {ICommonExpenseSettingRepository} from "@/server/billing/domain/repositories/commonExpenseSetting.repository";

// APP-04a — แถวเดียวต่อ workspace (PK = workSpaceId) ไม่มีแถว = เก็บค่าส่วนกลางตามปกติ
export class CommonExpenseSettingPrismaRepository implements ICommonExpenseSettingRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async isNotCollected(workSpaceId: string): Promise<boolean> {
        const setting = await this.client.commonExpenseSetting.findUnique({
            where: {workSpaceId},
            select: {notCollected: true},
        });
        return setting?.notCollected ?? false;
    }

    async setNotCollected(workSpaceId: string, notCollected: boolean, actorId?: string): Promise<void> {
        // ล้างสถานะ (false) บนหอที่ไม่เคยตั้ง = ไม่ต้องสร้างแถว — create ค่าส่วนกลางทุกครั้งเรียกมาที่นี่
        if (!notCollected) {
            await this.client.commonExpenseSetting.updateMany({
                where: {workSpaceId, notCollected: true},
                data: {notCollected: false, updatedBy: actorId ?? null},
            });
            return;
        }
        await this.client.commonExpenseSetting.upsert({
            where: {workSpaceId},
            update: {notCollected: true, updatedBy: actorId ?? null},
            create: {workSpaceId, notCollected: true, updatedBy: actorId ?? null},
        });
    }
}
