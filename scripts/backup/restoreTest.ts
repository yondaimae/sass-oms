// กติกาของ make restore-test / remove-restore-test (scripts/backup/restore-test.sh) — แยกเป็น pure function เพื่อ test ได้โดยไม่ต้องมี Docker/DB
// ดู docs/feature/ops/db-restore-test.md (Rule A-F), docs/feature/ops/backup-restore-interactive.md (Rule D', G, I) และวิธีใช้ใน docs/ops/backup-restore.md
// ทุกข้อความมีแค่ชื่อตาราง/จำนวน/host — ไม่มีค่าข้อมูล รหัสผ่าน หรือ key

export class RestoreTestError extends Error {
}

// ---------- Rule A: เป้าหมาย restore ต้องเป็น container ทิ้งได้ในเครื่องเท่านั้น ----------

export const CONTAINER_NAME = /^dorm-restore-test-[0-9a-f]{8}$/;
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);
// port มาตรฐานของ Postgres/Supavisor/Supabase local — ห้ามใช้แม้เป็น loopback (อาจเป็น DB จริงที่ forward มา)
export const RESERVED_PORTS = new Set([5432, 5433, 6543, 54321, 54322, 54323]);

export interface RestoreTarget {
    host: string;
    port: number;
    container: string;
    // ปลายทางของ Docker (DOCKER_HOST หรือ endpoint ของ docker context) — container จะรันบนเครื่องนั้น
    dockerEndpoint: string;
}

export interface KnownHost {
    source: string;
    host: string;
    port: number;
}

const normalizeHost = (host: string) => {
    const bare = host.replace(/^\[|]$/g, "").toLowerCase();
    return LOOPBACK.has(bare) ? "loopback" : bare;
};

// แยก host:port เองแบบเดียวกับ backup-db.sh — รหัสผ่านใน DB URL อาจมี @ (new URL() อ่านไม่ได้) จึงตัดถึง @ ตัวสุดท้าย
export function urlHostPort(value: string): { host: string; port: number } | null {
    const match = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(value.trim().replace(/^["']|["']$/g, ""));
    if (!match) return null;
    const scheme = match[1].toLowerCase();
    const rest = match[2];
    const afterCred = rest.includes("@") ? rest.slice(rest.lastIndexOf("@") + 1) : rest;
    const hostPort = afterCred.split(/[/?#]/)[0];
    const ipv6 = /^\[([^\]]+)](?::(\d+))?$/.exec(hostPort);
    const [host, portText] = ipv6 ? [ipv6[1], ipv6[2]] : [hostPort.split(":")[0], hostPort.split(":")[1]];
    if (!host) return null;
    const defaultPort = scheme.startsWith("postgres") ? 5432 : scheme === "http" ? 80 : 443;
    return {host, port: portText ? Number(portText) : defaultPort};
}

const ENV_URL_KEYS = ["DATABASE_URL", "DIRECT_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"];

export function hostsFromEnvValues(source: string, values: Record<string, string>): KnownHost[] {
    return ENV_URL_KEYS.flatMap((key) => {
        const parsed = values[key] ? urlHostPort(values[key]) : null;
        return parsed ? [{source: `${source} ${key}`, ...parsed}] : [];
    });
}

const isLocalDockerEndpoint = (endpoint: string) => endpoint === "" || endpoint.startsWith("unix://") || endpoint.startsWith("npipe://");

export function assertThrowawayTarget(target: RestoreTarget, known: KnownHost[]): void {
    if (!CONTAINER_NAME.test(target.container)) {
        throw new RestoreTestError(`container name must match ${CONTAINER_NAME} (got "${target.container}")`);
    }
    if (!isLocalDockerEndpoint(target.dockerEndpoint)) {
        throw new RestoreTestError(`Docker endpoint "${target.dockerEndpoint}" is not this machine — unset DOCKER_HOST / switch docker context to the local one`);
    }
    if (normalizeHost(target.host) !== "loopback") {
        throw new RestoreTestError(`restore target host must be 127.0.0.1/localhost (got "${target.host}")`);
    }
    if (!Number.isInteger(target.port) || target.port < 1024 || target.port > 65535 || RESERVED_PORTS.has(target.port)) {
        throw new RestoreTestError(`restore target port ${target.port} is reserved or invalid — must be a random high port`);
    }
    const hit = known.find((k) => normalizeHost(k.host) === normalizeHost(target.host) && k.port === target.port);
    if (hit) {
        throw new RestoreTestError(`restore target ${target.host}:${target.port} is the database of ${hit.source} — refusing`);
    }
}

// ---------- Rule B: จำนวนแถว ----------

export type Status = "pass" | "warn" | "fail";

export interface Check {
    status: Status;
    message: string;
}

export function parseCounts(text: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const [table, count] = trimmed.split(/\s+/);
        if (!table || count === undefined || !/^\d+$/.test(count)) throw new RestoreTestError(`bad counts line: "${trimmed.slice(0, 80)}"`);
        counts.set(table, Number(count));
    }
    return counts;
}

// ---------- Rule F: checksum เนื้อหาต่อตาราง (scripts/backup/table-checksums.sql) ----------

// "<schema>.<table> <md5>" ต่อบรรทัด
export function parseChecksums(text: string): Map<string, string> {
    const sums = new Map<string, string>();
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const [table, sum] = trimmed.split(/\s+/);
        if (!table || !sum || !/^[0-9a-f]{32}$/.test(sum)) throw new RestoreTestError(`bad checksums line: "${trimmed.slice(0, 80)}"`);
        sums.set(table, sum);
    }
    return sums;
}

// source = checksum ที่ make backup คำนวณใน snapshot เดียวกับ pg_dump (null = backup ก่อนมี source-checksums.txt)
export function compareChecksums(source: Map<string, string> | null, restored: Map<string, string>): Check[] {
    if (!source) return [{status: "warn", message: "backup predates source-checksums.txt — table content not verified (row counts only)"}];
    const differ = [...source].filter(([table, sum]) => restored.has(table) && restored.get(table) !== sum).map(([table]) => table);
    const missing = [...source.keys()].filter((table) => !restored.has(table));
    const extra = [...restored.keys()].filter((table) => !source.has(table));
    const checks: Check[] = [];
    if (differ.length) checks.push({status: "fail", message: `content differs from backup time: ${differ.sort().join(", ")}`});
    if (missing.length) checks.push({status: "fail", message: `checksummed at backup time but missing after restore: ${missing.sort().join(", ")}`});
    if (extra.length) checks.push({status: "fail", message: `restored tables with no backup-time checksum: ${extra.sort().join(", ")}`});
    if (!checks.length) checks.push({status: "pass", message: `table content checksums match backup time (${source.size} tables)`});
    return checks;
}

export function parseManifest(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const line of text.split("\n")) {
        const i = line.indexOf("=");
        if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return out;
}

export function serverMajor(manifest: Record<string, string>): number {
    const major = Number(/^(\d+)/.exec(manifest.server_version ?? "")?.[1]);
    if (!Number.isInteger(major) || major <= 0) throw new RestoreTestError("manifest.txt has no server_version");
    return major;
}

export interface TableRow {
    table: string;
    source: number | null;
    backupRestored: number | null;
    restored: number | null;
    status: Status;
}

/**
 * source = นับจาก DB ต้นทางตอน backup, backupRestored = นับหลัง restore ทดลองตอน backup (dump ไฟล์เดียวกัน), restored = รอบนี้
 * - restore dump เดียวกันต้องได้เท่าเดิมทุกแถว → restored ≠ backupRestored = fail
 * - source ≠ restored ได้เมื่อมีคนเขียนระหว่าง dump กับการนับ (backup-db.sh เตือนเหมือนกัน) → warn, ยกเว้น source > 0 แต่ได้ 0 = fail
 */
export function compareTableCounts(source: Map<string, number>, backupRestored: Map<string, number>, restored: Map<string, number>): {
    rows: TableRow[];
    checks: Check[];
} {
    const tables = [...new Set([...source.keys(), ...restored.keys()])].sort();
    const rows: TableRow[] = [];
    const missing: string[] = [];
    const lost: string[] = [];
    const mismatch: string[] = [];
    const drift: string[] = [];
    const extra: string[] = [];
    for (const table of tables) {
        const s = source.get(table) ?? null;
        const b = backupRestored.get(table) ?? null;
        const r = restored.get(table) ?? null;
        let status: Status = "pass";
        if (r === null) {
            missing.push(table);
            status = "fail";
        } else if (s === null) {
            extra.push(table);
            status = "warn";
        } else if (s > 0 && r === 0) {
            lost.push(table);
            status = "fail";
        } else if (b !== null && b !== r) {
            mismatch.push(table);
            status = "fail";
        } else if (s !== r) {
            drift.push(table);
            status = "warn";
        }
        rows.push({table, source: s, backupRestored: b, restored: r, status});
    }
    const checks: Check[] = [];
    const list = (names: string[]) => names.slice(0, 10).join(", ") + (names.length > 10 ? ` (+${names.length - 10})` : "");
    if (missing.length) checks.push({status: "fail", message: `tables missing after restore: ${list(missing)}`});
    if (lost.length) checks.push({status: "fail", message: `tables with rows at backup time but 0 after restore: ${list(lost)}`});
    if (mismatch.length) checks.push({status: "fail", message: `row counts differ from the backup-time restore of the same dump: ${list(mismatch)}`});
    if (drift.length) checks.push({status: "warn", message: `row counts differ from the live source count (written during backup?): ${list(drift)}`});
    if (extra.length) checks.push({status: "warn", message: `tables not in the backup-time counts: ${list(extra)}`});
    if (backupRestored.size === 0) checks.push({status: "warn", message: "backup has no restored-counts.txt — compared with source counts only"});
    if (!missing.length && !lost.length && !mismatch.length) {
        checks.push({status: "pass", message: `row counts match the backup-time counts (${restored.size} tables, ${sum(restored)} rows)`});
    }
    return {rows, checks};
}

const sum = (counts: Map<string, number>) => [...counts.values()].reduce((a, b) => a + b, 0);

export function checkTableTotal(manifest: Record<string, string>, restored: Map<string, number>): Check {
    const expected = Number(manifest.tables);
    if (!Number.isInteger(expected)) return {status: "warn", message: "manifest.txt has no tables= count"};
    return restored.size === expected
        ? {status: "pass", message: `table count matches manifest (${expected})`}
        : {status: "fail", message: `manifest says ${expected} tables, restore has ${restored.size}`};
}

// บัญชี login (auth.users/auth.identities) — backup ก่อนมี source-auth-counts.txt เทียบไม่ได้
export function checkAuthCounts(source: Map<string, number> | null, restored: Map<string, number>): Check[] {
    if (!source) return [{status: "warn", message: "backup predates source-auth-counts.txt — login accounts checked for non-empty only"}];
    const checks: Check[] = [];
    for (const [table, s] of source) {
        const r = restored.get(table);
        if (r === undefined) checks.push({status: "fail", message: `${table} missing after restore`});
        else if (s > 0 && r === 0) checks.push({status: "fail", message: `${table} had ${s} rows at backup time but 0 after restore`});
        else if (s !== r) checks.push({status: "warn", message: `${table} source=${s} restored=${r} (signup during backup?)`});
        else checks.push({status: "pass", message: `${table} matches backup-time count (${r})`});
    }
    return checks;
}

// ---------- Rule C: ตารางหลักต้องไม่ว่าง ----------

// ข้อมูลที่ระบบใช้งานไม่ได้ถ้าหาย (seed ของ plan/permission/menu + บัญชี/tenant/workspace จริง)
export const KEY_TABLES = [
    "public._prisma_migrations",
    "tenant.Plan",
    "tenant.Feature",
    "tenant.PlanFeature",
    "tenant.Menu",
    "tenant.Tenant",
    "tenant.WorkSpaces",
    "users.Role",
    "users.Permission",
    "users.RolePermission",
    "users.Profile",
    "users.Membership",
    "auth.users",
    "auth.identities",
] as const;

export function checkKeyTables(counts: Map<string, number>, keyTables: readonly string[] = KEY_TABLES): Check {
    const empty = keyTables.filter((table) => !counts.get(table));
    return empty.length
        ? {status: "fail", message: `key tables empty or missing: ${empty.join(", ")}`}
        : {status: "pass", message: `key tables non-empty (${keyTables.length})`};
}

// ---------- Rule D: migration ----------

export interface AppliedMigration {
    name: string;
    finished: boolean;
    rolledBack: boolean;
}

// แถวจาก psql -At -F ' ': "<migration_name> t|f t|f"
export function parseMigrations(text: string): AppliedMigration[] {
    return text.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
        const [name, finished, rolledBack] = line.split(/\s+/);
        if (!name || !["t", "f"].includes(finished) || !["t", "f"].includes(rolledBack)) {
            throw new RestoreTestError(`bad _prisma_migrations line: "${line.slice(0, 80)}"`);
        }
        return {name, finished: finished === "t", rolledBack: rolledBack === "t"};
    });
}

// ชื่อ ref ที่ส่งให้ git ได้อย่างปลอดภัย (tag/branch ธรรมดา) — กัน option injection และ revision syntax แปลกๆ
export function assertGitRefName(ref: string): void {
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(ref) || ref.includes("..") || ref.endsWith(".lock")) {
        throw new RestoreTestError(`VERSION "${ref.slice(0, 60)}" is not a plain git tag name`);
    }
}

// output ของ `git ls-tree --name-only <ref>:prisma/migrations` → ชื่อโฟลเดอร์ migration (ตัด migration_lock.toml ฯลฯ)
export function parseMigrationTree(text: string): string[] {
    return text.split("\n").map((l) => l.trim()).filter((name) => /^\d{14}_/.test(name));
}

// source = ชื่อเวอร์ชันที่ deploy อยู่ตอน backup (manifest หรือ VERSION ที่ตอบ) — รายการ migration มาจาก git ของเวอร์ชันนั้น ไม่ใช่ checkout
export function checkMigrations(applied: AppliedMigration[] | null, repoMigrations: string[], source = "the deployed version"): Check[] {
    if (!applied) return [{status: "fail", message: "public._prisma_migrations missing after restore"}];
    const checks: Check[] = [];
    const failed = applied.filter((m) => !m.finished && !m.rolledBack).map((m) => m.name);
    if (failed.length) checks.push({status: "fail", message: `unfinished (failed) migrations in backup: ${failed.join(", ")}`});
    const done = new Set(applied.filter((m) => m.finished && !m.rolledBack).map((m) => m.name));
    const repo = [...repoMigrations].sort();
    const repoLatest = repo[repo.length - 1];
    const backupLatest = [...done].sort().pop();
    const notApplied = repo.filter((name) => !done.has(name));
    const unknown = [...done].filter((name) => !repo.includes(name)).sort();
    if (unknown.length) checks.push({status: "fail", message: `backup has migrations ${source} does not: ${unknown.join(", ")}`});
    if (notApplied.length) {
        checks.push({
            status: "fail",
            message: `${source} migrations not in backup: ${notApplied.join(", ")} (backup latest ${backupLatest ?? "none"}, ${source} latest ${repoLatest})`,
        });
    }
    if (!failed.length && !unknown.length && !notApplied.length) {
        checks.push({status: "pass", message: `migration version matches ${source} latest (${repoLatest}, ${done.size} applied)`});
    }
    return checks;
}

// ---------- Rule E: ตัวอย่างถอดรหัส PII ----------

export interface PiiTally {
    ok: number;
    failed: number;
    plaintext: number;
    empty: number;
}

// นับอย่างเดียว — ค่าที่ถอดได้ทิ้งทันที ไม่คืน ไม่พิมพ์
export function tallyPii(values: (string | null)[], isEncrypted: (v: string) => boolean, decrypt: (v: string) => unknown): PiiTally {
    const tally: PiiTally = {ok: 0, failed: 0, plaintext: 0, empty: 0};
    for (const value of values) {
        if (value === null || value === "") tally.empty++;
        else if (!isEncrypted(value)) tally.plaintext++;
        else {
            try {
                decrypt(value);
                tally.ok++;
            } catch {
                tally.failed++;
            }
        }
    }
    return tally;
}

// ---------- SHOW_PII: ตัวอย่างที่ถอดแล้วให้เจ้าของดูด้วยตา (พิมพ์ลง terminal เท่านั้น — ไม่ลงไฟล์/manifest/log/summary) ----------

export type PiiShowMode = "full" | "masked";

// staging/dev = ค่าเต็ม, prod = mask — env ไม่รู้ = ปฏิเสธ (ไม่เดาว่าเป็น prod หรือไม่)
export function piiShowMode(env: string | null | undefined): PiiShowMode {
    if (env === "prod") return "masked";
    if (env === "staging" || env === "dev") return "full";
    throw new RestoreTestError("SHOW_PII=1 needs the backup's environment (dev|staging|prod), but this backup does not record it");
}

const graphemes = (value: string) => [...new Intl.Segmenter("th", {granularity: "grapheme"}).segment(value)].map((s) => s.segment);

// เก็บตัวแรก + ตัวสุดท้าย ที่เหลือเป็น * (นับเป็น grapheme — สระ/วรรณยุกต์ไทยไม่แยกจากพยัญชนะที่เกาะ) — 1 ตัว = "*", 2 ตัว = ตัวแรก + "*"
export function maskName(value: string): string {
    const g = graphemes(value.trim());
    if (g.length <= 1) return "*".repeat(g.length);
    if (g.length === 2) return `${g[0]}*`;
    return `${g[0]}${"*".repeat(g.length - 2)}${g[g.length - 1]}`;
}

// ตัวเลข 3 ตัวสุดท้ายเท่านั้น — ≤ 3 หลัก = * ทั้งหมด (ไม่เปิดเบอร์สั้นทั้งเบอร์)
export function maskPhone(value: string): string {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 3) return "*".repeat(digits.length);
    return `${"*".repeat(digits.length - 3)}${digits.slice(-3)}`;
}

export interface PiiSampleRow {
    workspace: string | null;
    room: string | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
}

// บรรทัดที่พิมพ์ลง terminal — ชื่อที่ไม่ได้เข้ารหัสไม่แสดงค่า (ไม่ใช่สิ่งที่ check นี้พิสูจน์), เบอร์แสดงเฉพาะเมื่อเข้ารหัสอยู่
export function piiSampleLines(rows: PiiSampleRow[], mode: PiiShowMode, isEncrypted: (v: string) => boolean, decrypt: (v: string) => string): string[] {
    const open = (v: string | null): { value: string } | { note: string } | null => {
        if (v === null || v === "") return null;
        if (!isEncrypted(v)) return {note: "(not encrypted)"};
        try {
            return {value: decrypt(v)};
        } catch {
            return {note: "(cannot decrypt)"};
        }
    };
    const shown = (o: ReturnType<typeof open>, mask: (v: string) => string) =>
        o === null ? "" : "value" in o ? (mode === "masked" ? mask(o.value) : o.value) : o.note;
    return rows.map((r, i) => {
        const name = [open(r.firstName), open(r.lastName)].map((o) => shown(o, maskName)).filter(Boolean).join(" ") || "(no name)";
        const phone = r.phone && isEncrypted(r.phone) ? `  phone ${shown(open(r.phone), maskPhone)}` : "";
        return `  ${i + 1}) workspace ${r.workspace ?? "-"}  room ${r.room ?? "-"}  name ${name}${phone}`;
    });
}

export function checkPii(total: PiiTally): Check {
    if (total.failed > 0) return {status: "fail", message: `PII decrypt: ${total.failed} failed, ${total.ok} ok — wrong key for this backup?`};
    if (total.ok === 0) return {status: "warn", message: `PII decrypt: no encrypted values sampled (plaintext=${total.plaintext}, empty=${total.empty})`};
    if (total.plaintext > 0) return {status: "warn", message: `PII decrypt: ${total.ok} ok, ${total.plaintext} still plaintext (backfill not run?)`};
    return {status: "pass", message: `PII decrypt: ${total.ok} ok, 0 failed`};
}

export const worst = (checks: Check[]): Status =>
    checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "pass";

// ---------- คำถาม/flag ของ make restore-test (docs/feature/ops/backup-restore-interactive.md Rule G) ----------

export interface RestoreFlags {
    file?: string;
    keyFile?: string;
    pii?: boolean;
    keep?: boolean;
    yes: boolean;
    version?: string;
    showPii?: boolean;
}

const blank = (v: string | undefined) => v === undefined || v.trim() === "";

function bool01(name: string, value: string | undefined): boolean | undefined {
    if (blank(value)) return undefined;
    if (value === "1") return true;
    if (value === "0") return false;
    throw new RestoreTestError(`${name} must be 0 or 1 (got "${value!.slice(0, 20)}")`);
}

// ค่าว่าง = ไม่ได้ส่ง flag (Makefile ส่งทุกตัวเป็น env แม้ไม่ได้ใส่)
export function parseFlags(env: Record<string, string | undefined>): RestoreFlags {
    if (!blank(env.YES) && env.YES !== "1") throw new RestoreTestError(`YES must be 1 (got "${env.YES!.slice(0, 20)}")`);
    const version = blank(env.VERSION) ? undefined : env.VERSION!.trim();
    if (version !== undefined) assertGitRefName(version);
    const pii = bool01("PII", env.PII);
    const showPii = bool01("SHOW_PII", env.SHOW_PII);
    if (showPii && pii === false) throw new RestoreTestError("SHOW_PII=1 needs PII=1 (samples are shown only after the PII decrypt check)");
    return {
        file: blank(env.FILE) ? undefined : env.FILE,
        keyFile: blank(env.KEY_FILE) ? undefined : env.KEY_FILE,
        pii,
        keep: bool01("KEEP", env.KEEP),
        yes: env.YES === "1",
        version,
        showPii,
    };
}

// flag ที่ยังขาด ตามลำดับคำถาม a-e — stdin ไม่ใช่ terminal + ขาดอะไร = error ทันที (ไม่ค้างรอ input)
export function missingAnswers(flags: RestoreFlags, {needsVersion}: { needsVersion: boolean }): string[] {
    const missing: string[] = [];
    if (!flags.file) missing.push("FILE");
    if (!flags.yes) missing.push("YES");
    if (needsVersion && !flags.version) missing.push("VERSION");
    if (!flags.keyFile) missing.push("KEY_FILE");
    if (flags.pii === undefined) missing.push("PII");
    if (flags.keep === undefined) missing.push("KEEP");
    return missing;
}

export interface BackupOrigin {
    env: string | null;
    version: string | null;
    revision: string | null;
    latestMigration: string | null;
}

const field = (manifest: Record<string, string>, key: string) => {
    const v = manifest[key]?.trim();
    return v && v !== "unknown" && v !== "none" ? v : null;
};

export function backupOrigin(manifest: Record<string, string>): BackupOrigin {
    return {
        env: field(manifest, "source_env"),
        version: field(manifest, "app_version"),
        revision: field(manifest, "app_revision"),
        latestMigration: field(manifest, "latest_migration"),
    };
}

export function describeOrigin(o: BackupOrigin): string {
    if (!o.env && !o.version) return "unknown environment, version not recorded";
    const version = o.version ? `${o.version}${o.revision ? ` @ ${o.revision.slice(0, 7)}` : ""}` : "(version not recorded)";
    return `${o.env ?? "unknown environment"} ${version}${o.latestMigration ? ` (${o.latestMigration})` : ""}`;
}

export interface BackupListItem {
    dir: string;
    label: string;
    tables: string;
    rows: string;
}

// backup ที่ cli.ts สร้าง: backups/<env>-<yyyymmdd-hhmmss>Z/ — ชื่อเรียงตามเวลาได้ตรงๆ ภายใน env เดียวกัน จึงเรียงด้วยส่วนเวลา
const stampOf = (dir: string) => /(\d{8}-\d{6}Z)$/.exec(dir)?.[1] ?? "";

export function listBackups(entries: { dir: string; manifest: string | null }[], limit = 5): BackupListItem[] {
    return [...entries]
        .sort((a, b) => stampOf(b.dir).localeCompare(stampOf(a.dir)) || b.dir.localeCompare(a.dir))
        .slice(0, limit)
        .map(({dir, manifest}) => {
            const m = parseManifest(manifest ?? "");
            const o = backupOrigin(m);
            const env = o.env ?? /^([a-z]+)-/.exec(dir)?.[1] ?? "?";
            return {dir, label: `${env} ${o.version ?? "(unknown)"}`, tables: m.tables ?? "?", rows: m.rows ?? "?"};
        });
}

// migration เทียบกับเวอร์ชันที่ backup บันทึกไว้เสมอ — backup เก่าที่ไม่มีต้องบอก tag เอง (VERSION=) ไม่มีทาง fallback ไป checkout
export function migrationRevision(manifest: Record<string, string>, answeredVersion?: string): { ref: string; label: string } {
    const o = backupOrigin(manifest);
    if (o.revision) return {ref: o.revision, label: o.version ?? o.revision.slice(0, 7)};
    if (!answeredVersion) {
        throw new RestoreTestError("backup does not record the app version it was taken from — pass VERSION=v<x.y.z> (the tag deployed when it was taken)");
    }
    assertGitRefName(answeredVersion);
    return {ref: answeredVersion, label: answeredVersion};
}

export function checkManifestCopy(outside: string | null, inside: string): Check {
    if (outside === null) return {status: "pass", message: "manifest read from inside the archive (no copy beside it)"};
    return outside.trim() === inside.trim()
        ? {status: "pass", message: "manifest beside the archive matches the one inside"}
        : {status: "fail", message: "manifest.txt beside the archive differs from the one inside — wrong folder or edited copy"};
}

// ---------- make remove-restore-test (Rule I) ----------

export interface RestoreContainer {
    name: string;
    keep: string;
    pid: string;
}

// keep=1 = owner สั่งเก็บไว้; ไม่มี label keep = สร้างก่อนมี label (ถือว่าเก็บไว้); keep=0 = รอบที่กำลังรัน — ลบเมื่อ process เจ้าของตายแล้วเท่านั้น
export function selectRemovable(containers: RestoreContainer[], isAlive: (pid: string) => boolean): string[] {
    return containers
        .filter((c) => CONTAINER_NAME.test(c.name))
        .filter((c) => c.keep !== "0" || !/^\d+$/.test(c.pid) || !isAlive(c.pid))
        .map((c) => c.name);
}

// ---------- สรุปท้ายผล (ภาษาไทย) ----------

export interface CheckGroup {
    name: string;
    status: Status;
}

export function thaiSummary(groups: CheckGroup[], elapsedSeconds: number): string {
    const n = (s: Status) => groups.filter((g) => g.status === s).length;
    const mark = {pass: "✓", warn: "!", fail: "✗"} as const;
    const verdict = n("fail") ? "ไม่ผ่าน — ห้ามพึ่ง backup นี้จนกว่าจะหาสาเหตุได้" : "ผ่าน — backup นี้ใช้ restore ได้";
    return [
        `สรุป: ${verdict}`,
        `  ผ่าน ${n("pass")} / ไม่ผ่าน ${n("fail")} / เตือน ${n("warn")} — ใช้เวลา ${elapsedSeconds} วินาที`,
        ...groups.map((g) => `  ${mark[g.status]} ${g.name}`),
    ].join("\n");
}
