// Fix: checksum ของ migration `20260925054447_add_plan_purchase_review` ที่บันทึกไว้ใน `_prisma_migrations` ไม่ตรงกับ
// migration.sql ปัจจุบัน (แก้ comment/format หลัง deploy ไปแล้ว) — ตรวจแล้วว่าผลลัพธ์ในฐานข้อมูลถูกต้องตรงกับที่ migration
// ตั้งใจให้เกิด (unique index มีอยู่, แถวเก่าถูก backfill เป็น APPROVED/slips ครบ) จึงแก้แค่ checksum ให้ตรงกับไฟล์จริง
// ไม่แตะข้อมูลผู้ใช้เลยแม้แต่แถวเดียว — idempotent (รันซ้ำได้ ถ้า checksum ตรงอยู่แล้วจะไม่ทำอะไร)
//
// รัน: pnpm exec tsx prisma/fix-migration-checksum-plan-purchase-review.ts
import {createHash} from "crypto";
import {readFileSync} from "fs";
import {join} from "path";
import {prisma} from "@/server/share/libs/prisma";

const MIGRATION_NAME = "20260925054447_add_plan_purchase_review";

async function main() {
    const migrationPath = join(process.cwd(), "prisma/migrations", MIGRATION_NAME, "migration.sql");
    const fileChecksum = createHash("sha256").update(readFileSync(migrationPath)).digest("hex");

    const [row] = await prisma.$queryRawUnsafe<{ checksum: string }[]>(
        `SELECT checksum FROM "_prisma_migrations" WHERE migration_name = $1`,
        MIGRATION_NAME,
    );

    if (!row) {
        console.log(`_prisma_migrations: no row found for ${MIGRATION_NAME} — nothing to do`);
        return;
    }
    if (row.checksum === fileChecksum) {
        console.log(`_prisma_migrations: checksum already matches the file (${fileChecksum}) — nothing to do`);
        return;
    }

    console.log(`_prisma_migrations: stored checksum ${row.checksum} does not match file checksum ${fileChecksum}`);
    await prisma.$executeRawUnsafe(
        `UPDATE "_prisma_migrations" SET checksum = $1 WHERE migration_name = $2`,
        fileChecksum,
        MIGRATION_NAME,
    );
    console.log(`_prisma_migrations: updated checksum for ${MIGRATION_NAME} to match migration.sql`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
