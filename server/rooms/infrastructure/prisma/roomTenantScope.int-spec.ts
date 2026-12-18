import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ตรวจผลของ migration 20261002120000_tenant_scope_on_rooms_and_memberships
// ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md — insert ที่ทดสอบออกแบบให้ถูกปฏิเสธจึงไม่เขียนข้อมูล
describe.skipIf(!process.env.DATABASE_URL)('tenant scope on rooms and memberships (phase 2)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule B: the database rejects a room without tenantId', async () => {
        await expect(prisma.$executeRaw`
            INSERT INTO "rooms"."Room" ("id", "name", "baseRent", "workSpaceId", "roomTypeId", "updatedAt")
            VALUES ('itest-no-tenant', 'itest', 0, 'itest-ws', 0, now())`).rejects.toThrow(/tenantId/);
    });

    it('Rule B: every existing room and membership has the tenantId of its workspace', async () => {
        const [rooms] = await prisma.$queryRaw<{ wrong: bigint }[]>`
            SELECT count(*) AS wrong FROM "rooms"."Room" r
            JOIN "tenant"."WorkSpaces" w ON w."id" = r."workSpaceId"
            WHERE r."tenantId" IS DISTINCT FROM w."tenantId"`;
        const [members] = await prisma.$queryRaw<{ wrong: bigint }[]>`
            SELECT count(*) AS wrong FROM "users"."Membership" m
            JOIN "tenant"."WorkSpaces" w ON w."id" = m."workspaceId"
            WHERE m."tenantId" IS DISTINCT FROM w."tenantId"`;
        expect(Number(rooms.wrong)).toBe(0);
        expect(Number(members.wrong)).toBe(0);
    });

    it('Rule C: no live membership points to a deleted workspace', async () => {
        const [result] = await prisma.$queryRaw<{ alive: bigint }[]>`
            SELECT count(*) AS alive FROM "users"."Membership" m
            JOIN "tenant"."WorkSpaces" w ON w."id" = m."workspaceId"
            WHERE w."deletedAt" IS NOT NULL AND m."deletedAt" IS NULL`;
        expect(Number(result.alive)).toBe(0);
    });

    it('Rule F: rooms and memberships no longer have a foreign key into the workspaces table', async () => {
        const fks = await prisma.$queryRaw<{ conname: string }[]>`
            SELECT conname FROM pg_constraint WHERE conname IN ('Room_workSpaceId_fkey', 'Membership_workspaceId_fkey')`;
        expect(fks).toEqual([]);
    });
});
