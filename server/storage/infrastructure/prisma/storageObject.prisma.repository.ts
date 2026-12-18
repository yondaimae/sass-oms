import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IStorageObjectRepository, StorageObjectRecord} from "@/server/storage/domain/repositories/storageObject.repository";

type PrismaClientLike = PrismaClient | ITransactionClient;

// construct ด้วย top-level `prisma` (ดู IStorageObjectRepository) — รับ tx ได้เพื่อ integration test เท่านั้น
export class StorageObjectPrismaRepository implements IStorageObjectRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    async record(object: Omit<StorageObjectRecord, 'createdAt' | 'claimedAt'>): Promise<void> {
        await this.client.storageObject.create({data: object});
    }

    async countByActorSince(actorId: string, bucket: string, since: Date): Promise<number> {
        return this.client.storageObject.count({where: {actorId, bucket, createdAt: {gte: since}}});
    }

    async findByPath(path: string, bucket: string): Promise<StorageObjectRecord | null> {
        const row = await this.client.storageObject.findFirst({where: {path, bucket}});
        return row ? this.toRecord(row) : null;
    }

    async claim(path: string, bucket: string, now: Date): Promise<boolean> {
        // ไม่ทับเวลาที่ claim ไว้แล้ว (แนบไฟล์เดิมซ้ำ = ยังนับว่าใช้ตั้งแต่ครั้งแรก)
        const {count} = await this.client.storageObject.updateMany({where: {path, bucket, claimedAt: null}, data: {claimedAt: now}});
        if (count > 0) return true;
        return (await this.client.storageObject.count({where: {path, bucket}})) > 0;
    }

    async listUnclaimedBefore(bucket: string, before: Date, limit: number): Promise<string[]> {
        const rows = await this.client.storageObject.findMany({
            where: {bucket, claimedAt: null, createdAt: {lt: before}},
            select: {path: true},
            orderBy: {createdAt: 'asc'},
            take: limit,
        });
        return rows.map((row) => row.path);
    }

    async deleteUnclaimed(bucket: string, paths: string[]): Promise<string[]> {
        if (paths.length === 0) return [];
        // statement เดียวลบเฉพาะแถวที่ยังไม่ถูก claim แล้วคืน path ที่ลบจริง — claim ที่แทรกเข้ามาหลัง list ทำให้แถวนั้นไม่ถูกลบ
        // และผู้เรียกจะไม่ลบไฟล์ของมัน (Prisma ไม่มี deleteManyAndReturn)
        const rows = await this.client.$queryRaw<{ path: string }[]>`
            DELETE FROM "logger"."StorageObject"
            WHERE "bucket" = ${bucket} AND "claimed_at" IS NULL AND "path" = ANY(${paths}::text[])
            RETURNING "path"`;
        return rows.map((row) => row.path);
    }

    async deleteByPath(path: string, bucket: string): Promise<void> {
        await this.client.storageObject.deleteMany({where: {path, bucket}});
    }

    async deleteBefore(before: Date, keepUnclaimedIn: readonly string[]): Promise<number> {
        const {count} = await this.client.storageObject.deleteMany({
            where: {
                createdAt: {lt: before},
                NOT: {claimedAt: null, bucket: {in: [...keepUnclaimedIn]}},
            },
        });
        return count;
    }

    private toRecord(row: {
        path: string; bucket: string; scopeId: string; actorId: string | null; sha256: string; size: number; mimeType: string;
        createdAt: Date; claimedAt: Date | null;
    }): StorageObjectRecord {
        return {
            path: row.path, bucket: row.bucket, scopeId: row.scopeId, actorId: row.actorId, sha256: row.sha256,
            size: row.size, mimeType: row.mimeType, createdAt: row.createdAt, claimedAt: row.claimedAt,
        };
    }
}
