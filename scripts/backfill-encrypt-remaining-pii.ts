import "dotenv/config";
import {Prisma, prisma} from "@/server/share/libs/prisma";
import {decryptPII} from "@/server/share/libs/crypto/piiCipher";
import {
    countPlaintextFields,
    hasUnredactedLogValue,
    planAttemptKey,
    planEncryptFields,
    planResetAttemptEmail,
    redactLogJson,
    verificationExitCode,
} from "./pii-backfill/planRowUpdate";
import {ENCRYPTED_PII_FIELDS} from "./pii-backfill/encryptedFields";

/**
 * F5 — เข้ารหัสข้อมูลส่วนบุคคล/การเงินที่ยังเป็น plaintext, hash key ของตาราง attempt และ scrub สำเนาใน AuditLog/ErrorLog
 * ดู docs/fix/security/encrypt-remaining-pii-f5.md และขั้นตอนต่อ environment ใน docs/deploy/production-runbook.md
 *
 *   pnpm exec tsx scripts/backfill-encrypt-remaining-pii.ts --dry-run   # นับอย่างเดียว ไม่เขียน
 *   pnpm exec tsx scripts/backfill-encrypt-remaining-pii.ts             # เขียนจริง แล้วตรวจซ้ำ (ต้องเหลือ 0)
 *   ... --dry-run --expect-none                                          # ตรวจหลัง apply: เหลือ > 0 = exit 1
 *   ปกติรันผ่าน make backfill-pii ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: ข้ามค่าที่เข้ารหัส/hash/redact แล้ว — หยุดกลางทางแล้วรันใหม่ได้
 * - พิมพ์เฉพาะจำนวน — ไม่พิมพ์ค่า, id หรือ key
 * - ต้องรันด้วย env ของ environment นั้น (DATABASE_URL + PROFILE_PII_ENCRYPTION_KEY ของมันเอง) — ผู้ใช้รันเอง
 */
const DRY_RUN = process.argv.includes("--dry-run");
// ใช้คู่กับ --dry-run หลัง apply — เหลือค่าที่ต้องย้าย = exit 1 (docs/feature/ops/data-script-runner.md Rule E)
const EXPECT_NONE = process.argv.includes("--expect-none");
const BATCH = 500;

const PAYMENT_METHOD_FIELDS = ENCRYPTED_PII_FIELDS.PaymentMethod;
const WORKSPACE_FIELDS = ENCRYPTED_PII_FIELDS.WorkSpaces;
const PLATFORM_FIELDS = ENCRYPTED_PII_FIELDS.PlatformPaymentSetting;
const AUDIT_JSON_FIELDS = ["input", "result", "before", "after", "metadata"] as const;

type Tally = { table: string; scanned: number; changed: number };
const tallies: Tally[] = [];
const tally = (table: string) => {
    const entry = {table, scanned: 0, changed: 0};
    tallies.push(entry);
    return entry;
};

// อ่านทีละ batch เรียงตาม id (keyset) — ไม่โหลดทั้งตารางเข้าหน่วยความจำ
async function forEachBatch<I extends string | bigint, T extends { id: I }>(load: (after: I | undefined) => Promise<T[]>, handle: (rows: T[]) => Promise<void>) {
    let after: I | undefined;
    for (;;) {
        const rows = await load(after);
        if (rows.length === 0) return;
        await handle(rows);
        after = rows[rows.length - 1].id;
    }
}

const idAfter = <I>(after: I | undefined) => (after === undefined ? {} : {id: {gt: after}});

// กันรันผิด key: ถ้า DB มี ciphertext อยู่แล้ว ต้องถอดได้ด้วย key ของ env นี้ ไม่งั้นข้อมูลใหม่จะเข้ารหัสด้วย key ที่ server อ่านไม่ได้
async function assertKeyMatchesDatabase() {
    const sample = await prisma.profile.findFirst({
        where: {OR: [{firstName: {startsWith: "v1."}}, {firstName: {startsWith: "v2."}}]},
        select: {firstName: true},
    });
    if (!sample) return;
    try {
        decryptPII(sample.firstName);
    } catch {
        throw new Error("PROFILE_PII_ENCRYPTION_KEY does not decrypt this database's existing data — wrong environment? Nothing was written.");
    }
}

async function encryptPaymentMethods() {
    const t = tally("PaymentMethod");
    await forEachBatch(
        (after: string | undefined) => prisma.paymentMethod.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, accountName: true, accountNumber: true, promptPayId: true, qrPayload: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const data = planEncryptFields(row, PAYMENT_METHOD_FIELDS);
                if (!data) continue;
                t.changed += 1;
                // updateMany ไม่แตะ @updatedAt ของแถว — การเข้ารหัสไม่ใช่การแก้ข้อมูลของผู้ใช้
                if (!DRY_RUN) await prisma.paymentMethod.updateMany({where: {id: row.id}, data});
            }
        },
    );
}

async function encryptWorkSpaces() {
    const t = tally("WorkSpaces");
    await forEachBatch(
        (after: string | undefined) => prisma.workSpaces.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, address: true, mobile: true, phone: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const data = planEncryptFields(row, WORKSPACE_FIELDS);
                if (!data) continue;
                t.changed += 1;
                if (!DRY_RUN) await prisma.workSpaces.updateMany({where: {id: row.id}, data});
            }
        },
    );
}

async function encryptPlatformPaymentSetting() {
    const t = tally("PlatformPaymentSetting");
    const rows = await prisma.platformPaymentSetting.findMany({select: {id: true, accountName: true, accountNumber: true, promptPayId: true}});
    for (const row of rows) {
        t.scanned += 1;
        const data = planEncryptFields(row, PLATFORM_FIELDS);
        if (!data) continue;
        t.changed += 1;
        if (!DRY_RUN) await prisma.platformPaymentSetting.updateMany({where: {id: row.id}, data});
    }
}

async function hashAuthAttempts() {
    const t = tally("AuthAttempt");
    await forEachBatch(
        (after: bigint | undefined) => prisma.authAttempt.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, key: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const key = planAttemptKey(row.key);
                if (!key) continue;
                t.changed += 1;
                if (!DRY_RUN) await prisma.authAttempt.update({where: {id: row.id}, data: {key}});
            }
        },
    );
}

async function hashPasswordResetAttempts() {
    const t = tally("PasswordResetAttempt");
    await forEachBatch(
        (after: bigint | undefined) => prisma.passwordResetAttempt.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, email: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const email = planResetAttemptEmail(row.email);
                if (!email) continue;
                t.changed += 1;
                if (!DRY_RUN) await prisma.passwordResetAttempt.update({where: {id: row.id}, data: {email}});
            }
        },
    );
}

const scrubJsonColumns = <K extends string>(row: Record<K, unknown>, columns: readonly K[]) => {
    const data: Partial<Record<K, Prisma.InputJsonValue>> = {};
    for (const column of columns) {
        const {value, changed} = redactLogJson(row[column]);
        if (changed) data[column] = value as Prisma.InputJsonValue;
    }
    return Object.keys(data).length > 0 ? data : null;
};

async function scrubAuditLogs() {
    const t = tally("AuditLog");
    await forEachBatch(
        (after: bigint | undefined) => prisma.auditLog.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, input: true, result: true, before: true, after: true, metadata: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const data = scrubJsonColumns(row, AUDIT_JSON_FIELDS);
                if (!data) continue;
                t.changed += 1;
                if (!DRY_RUN) await prisma.auditLog.update({where: {id: row.id}, data});
            }
        },
    );
}

async function scrubErrorLogs() {
    const t = tally("ErrorLog");
    await forEachBatch(
        (after: bigint | undefined) => prisma.errorLog.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, replay: true}}),
        async (rows) => {
            for (const row of rows) {
                t.scanned += 1;
                const data = scrubJsonColumns(row, ["replay"] as const);
                if (!data) continue;
                t.changed += 1;
                if (!DRY_RUN) await prisma.errorLog.update({where: {id: row.id}, data});
            }
        },
    );
}

// ตรวจซ้ำจาก DB หลังเขียน — นับสิ่งที่ยังเหลือต่อตาราง/field (หลังรันจริงต้องเป็น 0 ทุกแถว)
async function verify(): Promise<{ table: string; field: string; remaining: number }[]> {
    const remaining: Record<string, number> = {};
    const add = (table: string, counts: Record<string, number>) => {
        for (const [field, n] of Object.entries(counts)) remaining[`${table}.${field}`] = (remaining[`${table}.${field}`] ?? 0) + n;
    };
    const one = (table: string, field: string, hit: boolean) => add(table, {[field]: hit ? 1 : 0});

    await forEachBatch(
        (after: string | undefined) => prisma.paymentMethod.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, accountName: true, accountNumber: true, promptPayId: true, qrPayload: true}}),
        async (rows) => rows.forEach((row) => add("PaymentMethod", countPlaintextFields(row, PAYMENT_METHOD_FIELDS))),
    );
    await forEachBatch(
        (after: string | undefined) => prisma.workSpaces.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, address: true, mobile: true, phone: true}}),
        async (rows) => rows.forEach((row) => add("WorkSpaces", countPlaintextFields(row, WORKSPACE_FIELDS))),
    );
    (await prisma.platformPaymentSetting.findMany({select: {accountName: true, accountNumber: true, promptPayId: true}}))
        .forEach((row) => add("PlatformPaymentSetting", countPlaintextFields(row, PLATFORM_FIELDS)));
    await forEachBatch(
        (after: bigint | undefined) => prisma.authAttempt.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, key: true}}),
        async (rows) => rows.forEach((row) => one("AuthAttempt", "key", planAttemptKey(row.key) !== null)),
    );
    await forEachBatch(
        (after: bigint | undefined) => prisma.passwordResetAttempt.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, email: true}}),
        async (rows) => rows.forEach((row) => one("PasswordResetAttempt", "email", planResetAttemptEmail(row.email) !== null)),
    );
    await forEachBatch(
        (after: bigint | undefined) => prisma.auditLog.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, input: true, result: true, before: true, after: true, metadata: true}}),
        async (rows) => rows.forEach((row) => AUDIT_JSON_FIELDS.forEach((column) => one("AuditLog", column, hasUnredactedLogValue(row[column])))),
    );
    await forEachBatch(
        (after: bigint | undefined) => prisma.errorLog.findMany({where: idAfter(after), orderBy: {id: "asc"}, take: BATCH, select: {id: true, replay: true}}),
        async (rows) => rows.forEach((row) => one("ErrorLog", "replay", hasUnredactedLogValue(row.replay))),
    );

    return Object.entries(remaining).map(([name, count]) => {
        const [table, field] = name.split(".");
        return {table, field, remaining: count};
    });
}

async function main() {
    console.log(DRY_RUN ? "DRY RUN — nothing will be written\n" : "Backfill — writing changes\n");
    await assertKeyMatchesDatabase();

    await encryptPaymentMethods();
    await encryptWorkSpaces();
    await encryptPlatformPaymentSetting();
    await hashAuthAttempts();
    await hashPasswordResetAttempts();
    await scrubAuditLogs();
    await scrubErrorLogs();
    console.log(DRY_RUN ? "Rows that would change:" : "Rows changed:");
    console.table(tallies);

    const remaining = await verify();
    const total = remaining.reduce((sum, row) => sum + row.remaining, 0);
    console.log("Verification — plaintext values remaining (expected 0 after a real run):");
    console.table(remaining);
    if (DRY_RUN) {
        console.log(`Dry run: ${total} value(s) still to migrate.`);
    } else if (total > 0) {
        console.error(`Verification failed: ${total} value(s) are still plaintext. Re-run the script.`);
    } else {
        console.log("Verification passed: no plaintext values remain.");
    }
    if (DRY_RUN && EXPECT_NONE && total > 0) console.error(`--expect-none: ${total} value(s) still to migrate.`);
    process.exitCode = verificationExitCode({dryRun: DRY_RUN, expectNone: EXPECT_NONE, remaining: total});
}

main()
    .catch((error) => {
        // ข้อความของ error เท่านั้น — ไม่พิมพ์ stack ที่อาจมีค่าของแถว
        console.error(error instanceof Error ? error.message : "Backfill failed");
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
