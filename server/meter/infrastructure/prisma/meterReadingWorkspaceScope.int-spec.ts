import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ตรวจผลของ migration ที่ denormalize MeterReading.workSpaceId และถอด FK ไป rooms
// ดู docs/fix/architecture/phase4-meter-boundary.md — insert ที่ทดสอบออกแบบให้ถูกปฏิเสธจึงไม่เขียนข้อมูล
describe.skipIf(!process.env.DATABASE_URL)('meter reading workspace scope (phase 4)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule F: the database rejects a reading without workSpaceId', async () => {
        await expect(prisma.$executeRaw`
            INSERT INTO "meter"."MeterReading" ("id", "roomId", "type", "prevReading", "currReading", "unitPrice", "totalAmount",
                                                "cycleMonth", "cycleYear", "reason", "actorId", "updatedAt")
            VALUES ('itest-no-workspace', 'itest-room', 'WATER', 0, 0, 0, 0, 1, 2026, 'itest', 'itest', now())`)
            .rejects.toThrow(/workSpaceId/);
    });

    it('Rule F: every reading has the workspace of its room', async () => {
        const [result] = await prisma.$queryRaw<{ wrong: bigint }[]>`
            SELECT count(*) AS wrong FROM "meter"."MeterReading" m
            JOIN "rooms"."Room" r ON r."id" = m."roomId"
            WHERE m."workSpaceId" IS DISTINCT FROM r."workSpaceId"`;
        expect(Number(result.wrong)).toBe(0);
    });

    it('Rule F: MeterReading no longer has a foreign key into rooms', async () => {
        const fks = await prisma.$queryRaw<{ conname: string }[]>`
            SELECT conname FROM pg_constraint WHERE conname = 'MeterReading_roomId_fkey'`;
        expect(fks).toEqual([]);
    });
});
