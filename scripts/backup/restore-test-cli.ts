import {execFileSync} from "child_process";
import {existsSync, readdirSync, readFileSync, writeFileSync} from "fs";
import path from "path";
import {fileURLToPath} from "url";
import {parse} from "dotenv";
import pg from "pg";
import {ENCRYPTED_PII_FIELDS} from "../pii-backfill/encryptedFields";
import {
    assertGitRefName,
    assertThrowawayTarget,
    backupOrigin,
    Check,
    CheckGroup,
    checkAuthCounts,
    checkKeyTables,
    checkManifestCopy,
    checkMigrations,
    checkPii,
    checkTableTotal,
    compareChecksums,
    compareTableCounts,
    describeOrigin,
    hostsFromEnvValues,
    KnownHost,
    listBackups,
    migrationRevision,
    missingAnswers,
    parseChecksums,
    parseCounts,
    parseFlags,
    parseManifest,
    parseMigrations,
    parseMigrationTree,
    piiSampleLines,
    PiiSampleRow,
    piiShowMode,
    PiiTally,
    RestoreTarget,
    RestoreTestError,
    selectRemovable,
    serverMajor,
    tallyPii,
    thaiSummary,
    worst,
} from "./restoreTest";

/**
 * ตัวช่วยของ scripts/backup/restore-test.sh (make restore-test) และ remove-restore-test.sh — ดู docs/ops/backup-restore.md
 *   flags   --tty 0|1                                    ตรวจค่า FILE/KEY_FILE/PII/KEEP/YES/VERSION (env) — ไม่ใช่ terminal ต้องครบ (Rule G)
 *   list    --dir D                                      backup ที่เข้ารหัส 5 อันใหม่สุด (TSV: dir, label, tables, rows)
 *   origin  --manifest F --dir-name N [--version V]      ที่มาของ backup + ref ที่ใช้เทียบ migration ("ref: -" = ต้องถาม VERSION)
 *   guard   --host H --port P --container C --docker-endpoint E   Rule A (ก่อนสร้าง container)
 *   major   --dir D                                      Postgres major จาก manifest.txt ใน backup
 *   report  --dir D [--version V]                        Rule B-D, F — exit 1 เมื่อมี check ที่ fail; เขียน groups.json
 *   pii     --env <env> --dir D --host … --sample N [--show-samples 1]   Rule E — อ่านแค่ key PII จาก .env.<env>, พิมพ์แค่จำนวน;
 *           --show-samples 1 (SHOW_PII=1) = หลัง check ไม่ fail พิมพ์ 3 ตัวอย่างที่ถอดแล้วลง stdout เท่านั้น (prod = mask) — ไม่เขียนไฟล์
 *   summary --dir D --elapsed S                          สรุปภาษาไทย
 *   removable                                            stdin "name|keep|pid" ต่อบรรทัด → ชื่อ container ที่ลบได้ (Rule I)
 * ไม่อ่านค่าเชื่อมต่อ/key จาก process.env (Makefile export .env ของ dev มา) — รหัสผ่านของ container ชั่วคราวมาทาง RESTORE_TEST_PGPASSWORD
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ENV_FILES = [".env", ".env.dev", ".env.staging", ".env.prod", ".env.local", ".env.production"];
const PII_ENVS = ["dev", "staging", "prod"];
const PII_KEYS = ["PROFILE_PII_ENCRYPTION_KEY", "PII_ENCRYPTION_KEYS", "PII_ENCRYPTION_KEY_ID"];
// Prisma model → Postgres schema (ไฟล์ใน prisma/schema/) ของตารางที่มี field เข้ารหัส
const PII_TABLES: Record<string, { schema: string; fields: readonly string[] }> = {
    Profile: {schema: "users", fields: ["firstName", "lastName", "phone"]},
    PaymentMethod: {schema: "billing", fields: ENCRYPTED_PII_FIELDS.PaymentMethod},
    WorkSpaces: {schema: "tenant", fields: ENCRYPTED_PII_FIELDS.WorkSpaces},
    PlatformPaymentSetting: {schema: "users", fields: ENCRYPTED_PII_FIELDS.PlatformPaymentSetting},
};

function flag(args: string[], name: string): string {
    const i = args.indexOf(`--${name}`);
    const value = i === -1 ? undefined : args[i + 1];
    if (value === undefined) throw new RestoreTestError(`missing --${name}`);
    return value;
}

const optionalFlag = (args: string[], name: string) => (args.includes(`--${name}`) ? flag(args, name) : "");

// env file ของ repo + (test เท่านั้น) RESTORE_TEST_ENV_DIR — เพิ่ม host ที่ห้ามได้อย่างเดียว ลดของ repo ไม่ได้
function knownHosts(): KnownHost[] {
    const dirs = [ROOT, process.env.RESTORE_TEST_ENV_DIR].filter((d): d is string => Boolean(d));
    return dirs.flatMap((dir) => ENV_FILES.filter((f) => existsSync(path.join(dir, f)))
        .flatMap((f) => hostsFromEnvValues(dir === ROOT ? f : path.join(dir, f), parse(readFileSync(path.join(dir, f))))));
}

function targetFrom(args: string[]): RestoreTarget {
    return {
        host: flag(args, "host"),
        port: Number(flag(args, "port")),
        container: flag(args, "container"),
        dockerEndpoint: flag(args, "docker-endpoint"),
    };
}

const read = (dir: string, file: string) => readFileSync(path.join(dir, file), "utf8");
const readIfExists = (dir: string, file: string) => (existsSync(path.join(dir, file)) ? read(dir, file) : null);

const LABEL = {pass: "PASS", warn: "WARN", fail: "FAIL"} as const;
const printChecks = (checks: Check[]) => checks.forEach((c) => console.log(`  ${LABEL[c.status]}  ${c.message}`));
const cell = (n: number | null) => (n === null ? "-" : String(n));
const group = (name: string, checks: Check[]): CheckGroup => ({name, status: worst(checks)});

function flags(args: string[]): number {
    const parsed = parseFlags(process.env);
    if (flag(args, "tty") !== "1") {
        // VERSION ขึ้นกับ manifest — restore-test.sh ตรวจเองหลังอ่าน manifest
        const missing = missingAnswers(parsed, {needsVersion: false});
        if (missing.length) {
            throw new RestoreTestError(`not running in a terminal — pass ${missing.map((m) => `${m}=…`).join(" ")} (or run make restore-test in a terminal to be asked)`);
        }
    }
    return 0;
}

function list(args: string[]): number {
    const dir = flag(args, "dir");
    if (!existsSync(dir)) return 0;
    const entries = readdirSync(dir, {withFileTypes: true})
        .filter((e) => e.isDirectory() && existsSync(path.join(dir, e.name, "backup.tar.age")))
        .map((e) => ({dir: e.name, manifest: readIfExists(path.join(dir, e.name), "manifest.txt")}));
    for (const b of listBackups(entries)) console.log([b.dir, b.label, b.tables, b.rows].join("\t"));
    return 0;
}

const commitExists = (ref: string) => {
    try {
        execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {cwd: ROOT, stdio: "ignore"});
        return true;
    } catch {
        return false;
    }
};

function origin(args: string[]): number {
    const manifest = parseManifest(readFileSync(flag(args, "manifest"), "utf8"));
    const o = backupOrigin(manifest);
    // backup เก่าไม่มี source_env — ชื่อโฟลเดอร์จาก make backup (prod-20261126-091058Z) บอกได้
    const env = o.env ?? /^(dev|staging|prod)-\d{8}-\d{6}Z$/.exec(flag(args, "dir-name"))?.[1] ?? "";
    console.log(`describe: ${describeOrigin({...o, env: env || null})}`);
    console.log(`env: ${env}`);
    const version = optionalFlag(args, "version");
    if (!o.revision && !version) {
        console.log("ref: -");
        return 0;
    }
    const {ref, label} = migrationRevision(manifest, version || undefined);
    if (!commitExists(ref)) throw new RestoreTestError(`${label} (${ref.slice(0, 12)}) is not in this repo — git fetch --tags origin, then run again`);
    console.log(`ref: ${label}`);
    return 0;
}

// prisma/migrations ของ ref ใน git (ไม่แตะ working tree)
function refMigrations(ref: string): string[] {
    if (!/^[0-9a-f]{40}$/.test(ref)) assertGitRefName(ref);
    if (!commitExists(ref)) throw new RestoreTestError(`${ref} not found in this repo — git fetch --tags origin`);
    const tree = execFileSync("git", ["ls-tree", "--name-only", `${ref}^{commit}:prisma/migrations`], {cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
    const names = parseMigrationTree(tree);
    if (!names.length) throw new RestoreTestError(`no migrations under prisma/migrations at ${ref}`);
    return names;
}

function report(args: string[]): number {
    const dir = flag(args, "dir");
    const manifestText = read(dir, "manifest.txt");
    const manifest = parseManifest(manifestText);
    const source = parseCounts(read(dir, "source-counts.txt"));
    const backupRestored = parseCounts(readIfExists(dir, "backup-restored-counts.txt") ?? "");
    const restored = parseCounts(read(dir, "now-counts.txt"));
    const sourceAuthText = readIfExists(dir, "source-auth-counts.txt");
    const restoredAuth = parseCounts(read(dir, "now-auth-counts.txt"));
    const migrationsText = readIfExists(dir, "migrations.txt");
    const sourceSumsText = readIfExists(dir, "source-checksums.txt");
    const sourceSums = sourceSumsText === null ? null : parseChecksums(sourceSumsText);
    const restoredSums = parseChecksums(read(dir, "now-checksums.txt"));
    // migration เทียบกับเวอร์ชันที่ backup บันทึกไว้ (หรือ VERSION ที่ตอบสำหรับ backup เก่า) — ไม่ใช่ checkout
    const {ref, label} = migrationRevision(manifest, optionalFlag(args, "version") || undefined);
    const deployedMigrations = refMigrations(ref);

    const {rows, checks: countChecks} = compareTableCounts(source, backupRestored, restored);
    // content: same = checksum เท่ากับตอน backup, DIFF = ไม่เท่า, - = backup เก่าที่ไม่มี checksum / ไม่มีตารางนี้ฝั่งใดฝั่งหนึ่ง
    const content = (table: string) => {
        const before = sourceSums?.get(table);
        const after = restoredSums.get(table);
        return before === undefined || after === undefined ? "-" : before === after ? "same" : "DIFF";
    };
    const width = Math.max(...rows.map((r) => r.table.length), 5);
    console.log(`\n${"table".padEnd(width)}  ${"backup".padStart(8)}  ${"verified".padStart(8)}  ${"restored".padStart(8)}  content`);
    for (const r of rows) {
        console.log(`${r.table.padEnd(width)}  ${cell(r.source).padStart(8)}  ${cell(r.backupRestored).padStart(8)}  ${cell(r.restored).padStart(8)}  ${content(r.table).padEnd(7)}  ${r.status === "pass" ? "" : LABEL[r.status]}`);
    }
    for (const [table, count] of restoredAuth) console.log(`${table.padEnd(width)}  ${"".padStart(8)}  ${"".padStart(8)}  ${String(count).padStart(8)}`);
    console.log("  (backup = live count at backup time, verified = backup-time test restore of the same dump,\n   content = md5 of every row in primary-key order vs. the same checksum taken in the pg_dump snapshot)");

    const groups: [string, Check[]][] = [
        ["manifest ตรงกับสำเนาข้างไฟล์", [checkManifestCopy(readIfExists(dir, "beside-manifest.txt"), manifestText)]],
        ["จำนวนแถวตรงกับตอน backup", countChecks],
        ["จำนวนตารางตรงกับ manifest", [checkTableTotal(manifest, restored)]],
        ["checksum เนื้อหาต่อตาราง", compareChecksums(sourceSums, restoredSums)],
        ["บัญชี login", checkAuthCounts(sourceAuthText === null ? null : parseCounts(sourceAuthText), restoredAuth)],
        ["ตารางหลักไม่ว่าง", [checkKeyTables(new Map([...restored, ...restoredAuth]))]],
        [`migration ตรงกับ ${label}`, checkMigrations(migrationsText === null ? null : parseMigrations(migrationsText), deployedMigrations, label)],
    ];
    const checks = groups.flatMap(([, c]) => c);
    console.log("\nchecks:");
    printChecks(checks);
    writeFileSync(path.join(dir, "groups.json"), JSON.stringify(groups.map(([name, c]) => group(name, c))));
    return worst(checks) === "fail" ? 1 : 0;
}

// ตัวอย่างสำหรับ SHOW_PII — workspace + ห้องแรก (ที่ยังไม่ลบ) + สมาชิก 1 คน ต่อ workspace (ห้องไม่เก็บชื่อผู้เช่า — ชื่อคนที่เข้ารหัสอยู่ที่ Profile)
const PII_SAMPLE_SQL = `select distinct on (w.id) w.name as workspace,
  (select r.name from rooms."Room" r where r."workSpaceId" = w.id and r."deletedAt" is null order by r.name limit 1) as room,
  p."firstName" as "firstName", p."lastName" as "lastName", p.phone as phone
from tenant."WorkSpaces" w
join users."Membership" m on m."workspaceId" = w.id and m."deletedAt" is null
join users."Profile" p on p.id = m."profileId"
where w."deletedAt" is null
order by w.id, p.id
limit 3`;

function piiEnv(env: string): Record<string, string> {
    if (!PII_ENVS.includes(env)) throw new RestoreTestError(`PII check needs the backup's environment (${PII_ENVS.join("|")}), got "${env}"`);
    // RESTORE_TEST_PII_ENV_DIR = seam ของ pnpm test:backup เท่านั้น (Makefile ลบทิ้งก่อนเรียก)
    const file = path.join(process.env.RESTORE_TEST_PII_ENV_DIR || ROOT, `.env.${env}`);
    const label = path.basename(file);
    if (!existsSync(file)) throw new RestoreTestError(`${label} not found — PII check needs the key of the environment the backup came from`);
    const values = parse(readFileSync(file));
    if (!values.PROFILE_PII_ENCRYPTION_KEY?.trim()) throw new RestoreTestError(`${label} has no PROFILE_PII_ENCRYPTION_KEY`);
    return Object.fromEntries(PII_KEYS.filter((k) => values[k]).map((k) => [k, values[k]]));
}

async function pii(args: string[]): Promise<number> {
    const target = targetFrom(args);
    assertThrowawayTarget(target, knownHosts());
    const env = flag(args, "env");
    const showSamples = optionalFlag(args, "show-samples") === "1";
    const mode = showSamples ? piiShowMode(env) : null; // env ไม่รู้ = ปฏิเสธก่อนต่อ DB
    const keys = piiEnv(env);
    const dir = flag(args, "dir");
    const sample = Number(flag(args, "sample"));
    if (!Number.isInteger(sample) || sample <= 0) throw new RestoreTestError("--sample must be a positive integer");
    const password = process.env.RESTORE_TEST_PGPASSWORD;
    if (!password) throw new RestoreTestError("RESTORE_TEST_PGPASSWORD is not set");
    Object.assign(process.env, keys);
    // import หลังตั้ง key — piiCipher อ่าน env ตอนเรียก แต่ไม่ให้ module อื่นเห็น key ก่อนเวลา
    const {decryptPII, isEncryptedPII} = await import("@/server/share/libs/crypto/piiCipher");

    const client = new pg.Client({host: target.host, port: target.port, user: "postgres", password, database: "postgres"});
    await client.connect();
    const total: PiiTally = {ok: 0, failed: 0, plaintext: 0, empty: 0};
    let samples: PiiSampleRow[] = [];
    try {
        console.log(`\nPII decrypt sample (up to ${sample} rows per field, counts only):`);
        for (const [table, {schema, fields}] of Object.entries(PII_TABLES)) {
            for (const field of fields) {
                const {rows} = await client.query<{ v: string | null }>(`select "${field}" as v from "${schema}"."${table}" limit $1`, [sample]);
                const tally = tallyPii(rows.map((r) => r.v), isEncryptedPII, decryptPII);
                (Object.keys(total) as (keyof PiiTally)[]).forEach((k) => (total[k] += tally[k]));
                console.log(`  ${`${schema}.${table}.${field}`.padEnd(44)} ok=${tally.ok} failed=${tally.failed} plaintext=${tally.plaintext} empty=${tally.empty}`);
            }
        }
        if (mode && total.failed === 0) samples = (await client.query<PiiSampleRow>(PII_SAMPLE_SQL)).rows;
    } finally {
        await client.end();
    }
    const check = checkPii(total);
    printChecks([check]);
    // pii-group.json มีแค่ชื่อกลุ่ม + สถานะ — ตัวอย่างไม่ลงไฟล์ใดๆ (summary อ่านไฟล์นี้)
    writeFileSync(path.join(dir, "pii-group.json"), JSON.stringify(group("ถอดรหัส PII", [check])));
    if (mode && check.status !== "fail") {
        console.log(`\nDecrypted samples (${mode === "masked" ? "prod — masked" : `${env} — full value`}; compare with the app, terminal only):`);
        const lines = piiSampleLines(samples, mode, isEncryptedPII, decryptPII);
        console.log(lines.length ? lines.join("\n") : "  (no workspace with a member to sample)");
    }
    return check.status === "fail" ? 1 : 0;
}

function summary(args: string[]): number {
    const dir = flag(args, "dir");
    const groups: CheckGroup[] = JSON.parse(readIfExists(dir, "groups.json") ?? "[]");
    const piiGroup = readIfExists(dir, "pii-group.json");
    if (piiGroup) groups.push(JSON.parse(piiGroup));
    console.log(`\n${thaiSummary(groups, Number(flag(args, "elapsed")))}`);
    return 0;
}

const isAlive = (pid: string) => {
    try {
        process.kill(Number(pid), 0);
        return true;
    } catch (error) {
        return (error as { code?: string }).code === "EPERM";
    }
};

function removable(): number {
    const containers = readFileSync(0, "utf8").split("\n").filter(Boolean).map((line) => {
        const [name = "", keep = "", pid = ""] = line.split("|");
        return {name, keep, pid};
    });
    for (const name of selectRemovable(containers, isAlive)) console.log(name);
    return 0;
}

async function main(): Promise<number> {
    const [command, ...args] = process.argv.slice(2);
    switch (command) {
        case "flags":
            return flags(args);
        case "list":
            return list(args);
        case "origin":
            return origin(args);
        case "guard":
            assertThrowawayTarget(targetFrom(args), knownHosts());
            console.log("[restore-test] target guard ok (local throwaway container)");
            return 0;
        case "major":
            console.log(serverMajor(parseManifest(read(flag(args, "dir"), "manifest.txt"))));
            return 0;
        case "report":
            return report(args);
        case "pii":
            return pii(args);
        case "summary":
            return summary(args);
        case "removable":
            return removable();
        default:
            throw new RestoreTestError("usage: restore-test-cli.ts flags|list|origin|guard|major|report|pii|summary|removable …");
    }
}

main()
    .then((code) => {
        process.exitCode = code;
    })
    .catch((error: unknown) => {
        // RestoreTestError ไม่มีค่า secret — error อื่นพิมพ์แค่ชนิด + code (เช่น ECONNREFUSED, 42P01) เพราะข้อความอาจมีค่าเชื่อมต่อ/ข้อมูล
        const code = (error as { code?: unknown })?.code;
        const kind = `${error instanceof Error ? error.name : "error"}${typeof code === "string" ? ` ${code}` : ""}`;
        console.error(`[restore-test] error: ${error instanceof RestoreTestError ? error.message : `unexpected ${kind}`}`);
        process.exitCode = 1;
    });
