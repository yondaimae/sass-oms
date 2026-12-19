import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง DB จริง (DATABASE_URL ชี้ dev/test DB) — ตรวจผลของ migration ที่ย้าย WorkSpaces เข้า schema tenant
// ด้วย ALTER TABLE ... SET SCHEMA ดู docs/fix/architecture/merge-workspaces-into-tenant.md
// insert ออกแบบให้ถูก FK ปฏิเสธ จึงไม่เขียนข้อมูลลง DB
const MISSING_ID = 'itest-does-not-exist';

describe.skipIf(!process.env.DATABASE_URL)('WorkSpaces table location (phase 0)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule B: WorkSpaces lives in the tenant schema and the workspaces schema is gone', async () => {
        const tables = await prisma.$queryRaw<{ table_schema: string }[]>`
            SELECT table_schema FROM information_schema.tables WHERE table_name = 'WorkSpaces'`;
        const schemas = await prisma.$queryRaw<{ schema_name: string }[]>`
            SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'workspaces'`;

        expect(tables.map((t) => t.table_schema)).toEqual(['tenant']);
        expect(schemas).toEqual([]);
    });

    // FK Room → WorkSpaces ถูกถอดใน phase 2 (ข้อมูลข้าม domain เก็บเป็น scalar) — test ฝั่งห้องถูกลบพร้อม domain ห้องใน S2a
    // (docs/feature/bakery/S2a-remove-dorm-business-code.md)

    it('Rule B: a workspace still cannot reference a tenant that does not exist', async () => {
        await expect(prisma.workSpaces.create({
            data: {name: 'itest-workspace', tenantId: MISSING_ID},
        })).rejects.toMatchObject({code: 'P2003'}); // foreign key constraint violation
    });
});
