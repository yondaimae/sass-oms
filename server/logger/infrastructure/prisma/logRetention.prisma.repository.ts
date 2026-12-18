import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {ILogRetentionRepository} from "@/server/logger/domain/repositories/logRetention.repository";

// ลบ log เก่าทีละชุด (B6) — Prisma deleteMany ไม่มี LIMIT จึงใช้ raw SQL ที่ระบุ schema/ตารางของ logger เอง
// เลือกชุดด้วย createdAt (มี index) ไม่ใช่ช่วง id — id ไม่รับประกันว่าเรียงตามเวลา ดู docs/feature/logger/b6-data-retention.md
export class LogRetentionPrismaRepository implements ILogRetentionRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    deleteAuditLogsBatch(cutoff: Date, limit: number): Promise<number> {
        return this.client.$executeRaw`
            DELETE FROM logger."AuditLog"
            WHERE id IN (SELECT id FROM logger."AuditLog" WHERE "createdAt" < ${cutoff} ORDER BY "createdAt" LIMIT ${limit})`;
    }

    deleteErrorLogsBatch(cutoff: Date, limit: number): Promise<number> {
        return this.client.$executeRaw`
            DELETE FROM logger."ErrorLog"
            WHERE id IN (SELECT id FROM logger."ErrorLog" WHERE created_at < ${cutoff} ORDER BY created_at LIMIT ${limit})`;
    }
}
