import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {execFileSync, spawnSync} from 'child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'fs';
import {randomBytes} from 'crypto';
import {tmpdir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';
import {encryptPII} from '@/server/share/libs/crypto/piiCipher';

// พิสูจน์ว่าตัวตรวจจับของเสียได้จริง — backup-db.sh จริง → tar | age → restore-test.sh จริง กับ fixture ใน Docker
// รัน: pnpm test:backup (ต้องเปิด Docker) — บังคับเมื่อแก้อะไรใน scripts/backup/ (CLAUDE.md) — docs/feature/ops/backup-restore-interactive.md
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RESTORE = path.join(ROOT, 'scripts/backup/restore-test.sh');
const BACKUP = path.join(ROOT, 'scripts/backup/backup-db.sh');
const TAG = 'v0.8.0';
const SOURCE = `dorm-bkfix-${process.pid}`;
const SOURCE_PORT = 40000 + (process.pid % 9000);
const SOURCE_PW = 'fixture-only';

let work: string;
let goodKey: string;
let wrongKey: string;
let piiEnvDir: string;
// ค่าจริงที่เข้ารหัสใน fixture (SHOW_PII) — prod ต้องไม่เห็นค่าเต็ม และทุกกรณีต้องไม่ลง disk
const PEOPLE = [
    {first: 'สมชาย', last: 'ใจดี', phone: '0812345671'},
    {first: 'สมหญิง', last: 'รักเรียน', phone: '0812345672'},
    {first: 'Johnathan', last: 'Smith', phone: '0812345673'},
];
const SECRETS = PEOPLE.flatMap((p) => [p.first, p.last, p.phone]);
const sqlText = (v: string) => `'${v.replace(/'/g, "''")}'`;

const sh = (cmd: string, args: string[], input?: string) => execFileSync(cmd, args, {cwd: ROOT, encoding: 'utf8', input});
const restoreContainers = () => sh('docker', ['ps', '-aq', '--filter', 'label=dorm.restore-test=1']).trim().split('\n').filter(Boolean).sort();

// เหมือน make restore-test ที่ใส่ flag ครบ — stdin ไม่ใช่ terminal: ถ้าสคริปต์ถามอะไร = error (ไม่ค้าง)
function restore(env: Record<string, string>) {
    const result = spawnSync('bash', [RESTORE], {
        cwd: ROOT,
        encoding: 'utf8',
        input: '',
        env: {PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: tmpdir(), FILE: path.join(work, 'good'), KEY_FILE: goodKey, PII: '0', KEEP: '0', YES: '1', ...env} as unknown as NodeJS.ProcessEnv,
    });
    return {status: result.status, out: `${result.stdout}\n${result.stderr}`};
}

function fixtureSql(): string {
    const migrations = sh('git', ['ls-tree', '--name-only', `${TAG}^{commit}:prisma/migrations`]).split('\n').filter((m) => /^\d{14}_/.test(m));
    const keyTables = ['tenant.Plan', 'tenant.Feature', 'tenant.PlanFeature', 'tenant.Menu', 'tenant.Tenant', 'tenant.WorkSpaces',
        'users.Role', 'users.Permission', 'users.RolePermission', 'users.Membership'];
    return [
        'create schema users; create schema logger; create schema tenant; create schema rooms; create schema billing; create schema meter; create schema auth;',
        'create table public._prisma_migrations(id text primary key, migration_name text, finished_at timestamptz, rolled_back_at timestamptz, checksum text, started_at timestamptz default now(), applied_steps_count int default 1, logs text);',
        ...migrations.map((m, i) => `insert into public._prisma_migrations(id, migration_name, finished_at, checksum) values ('${i}', '${m}', now(), 'x');`),
        ...keyTables.map((t) => {
            const [s, n] = t.split('.');
            return `create table ${s}."${n}"(id text primary key, name text); insert into ${s}."${n}" select 'x'||g, 'n'||g from generate_series(1,5) g;`;
        }),
        `create table users."Profile"(id text primary key, "firstName" text, "lastName" text, phone text, amt numeric(12,4), j jsonb, "createdAt" timestamptz default now());`,
        `insert into users."Profile"(id, "firstName", amt, j) select 'p'||g, 'name'||g, g/3.0, jsonb_build_object('g', g) from generate_series(1,40) g;`,
        // PII: 3 คนแรกเข้ารหัส (ที่เหลือ plaintext เหมือน DB ที่ยังไม่ backfill ครบ) + workspace/สมาชิก สำหรับตัวอย่าง SHOW_PII (ตาราง rooms ยังอยู่ใน fixture แทน backup เก่าของ Dorm — query ตัวอย่างไม่อ่านแล้ว)
        ...PEOPLE.map((p, i) => `update users."Profile" set "firstName" = ${sqlText(encryptPII(p.first))}, "lastName" = ${sqlText(encryptPII(p.last))}, phone = ${sqlText(encryptPII(p.phone))} where id = 'p${i + 1}';`),
        `alter table tenant."WorkSpaces" add column address text, add column mobile text, add column phone text, add column "deletedAt" timestamptz;`,
        `alter table users."Membership" add column "profileId" text, add column "workspaceId" text, add column "deletedAt" timestamptz;`,
        `update users."Membership" set "profileId" = 'p' || substr(id, 2), "workspaceId" = id;`,
        `create table rooms."Room"(id text primary key, name text, "workSpaceId" text, "deletedAt" timestamptz);`,
        `insert into rooms."Room" select 'r'||g, 'A10'||g, 'x'||g, null from generate_series(1,5) g; insert into rooms."Room" values ('rdel', 'A000', 'x1', now());`,
        `create table billing."PaymentMethod"(id text primary key, "accountName" text, "accountNumber" text, "promptPayId" text, "qrPayload" text);`,
        `create table users."PlatformPaymentSetting"(id text primary key, "accountName" text, "accountNumber" text, "promptPayId" text);`,
        'create table billing."Invoice"(id text primary key, total numeric(12,2)); insert into billing."Invoice" select \'i\'||g, g*100.5 from generate_series(1,12) g;',
        'create table auth.users(id uuid primary key, email text); create table auth.identities(id uuid primary key, user_id uuid);',
        `insert into auth.users select gen_random_uuid(), 'u'||g||'@example.test' from generate_series(1,3) g; insert into auth.identities select gen_random_uuid(), id from auth.users;`,
    ].join('\n');
}

function encrypt(dir: string, out: string, key: string) {
    const recipient = sh('age-keygen', ['-y', key]).trim();
    mkdirSync(path.dirname(out), {recursive: true});
    execFileSync('bash', ['-o', 'pipefail', '-c', 'tar -C "$1" -cf - . | age -r "$2" -o "$3"', '_', dir, recipient, out]);
}

beforeAll(() => {
    sh('docker', ['info']); // ไม่มี Docker = fail (ห้าม skip — ต้องรันก่อนส่งงานที่แตะ scripts/backup/)
    work = mkdtempSync(path.join(tmpdir(), 'dorm-backup-spec-'));
    goodKey = path.join(work, 'good.key');
    wrongKey = path.join(work, 'wrong.key');
    sh('age-keygen', ['-o', goodKey]);
    sh('age-keygen', ['-o', wrongKey]);
    // key PII ของ fixture — restore-test อ่านจาก .env.<env ของ backup> ใน RESTORE_TEST_PII_ENV_DIR (seam ของ test)
    const piiKey = randomBytes(32).toString('base64');
    process.env.PROFILE_PII_ENCRYPTION_KEY = piiKey;
    piiEnvDir = mkdtempSync(path.join(work, 'pii-env-'));
    for (const env of ['prod', 'staging']) writeFileSync(path.join(piiEnvDir, `.env.${env}`), `PROFILE_PII_ENCRYPTION_KEY=${piiKey}\n`);

    sh('docker', ['run', '-d', '--rm', '--name', SOURCE, '-e', `POSTGRES_PASSWORD=${SOURCE_PW}`, '-p', `127.0.0.1:${SOURCE_PORT}:5432`, 'postgres:17']);
    for (let i = 0; i < 60; i++) {
        if (spawnSync('docker', ['exec', SOURCE, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-Atc', 'select 1']).status === 0) break;
        spawnSync('sleep', ['1']);
    }
    sh('docker', ['exec', '-i', SOURCE, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], fixtureSql());

    // backup ตามที่ make backup ทำ (cli.ts ส่งเวอร์ชันที่อ่านจาก VPS เข้า env)
    const bk = path.join(work, 'bk');
    execFileSync('bash', [BACKUP, bk], {
        cwd: ROOT,
        stdio: 'pipe',
        env: {
            PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: tmpdir(), PGSSLMODE: 'disable',
            DB_URL: `postgresql://postgres:${SOURCE_PW}@host.docker.internal:${SOURCE_PORT}/postgres`,
            SOURCE_ENV: 'prod', APP_VERSION: TAG, APP_REVISION: sh('git', ['rev-parse', `${TAG}^{commit}`]).trim(), APP_VERSION_SOURCE: 'image-labels',
        } as unknown as NodeJS.ProcessEnv,
    });
    encrypt(bk, path.join(work, 'good/backup.tar.age'), goodKey);
    copyFileSync(path.join(bk, 'manifest.txt'), path.join(work, 'good/manifest.txt'));

    // backup เดียวกันที่ manifest บอกว่ามาจาก staging (SHOW_PII แสดงค่าเต็ม)
    const stg = path.join(work, 'bk-staging');
    execFileSync('cp', ['-R', bk, stg]);
    writeFileSync(path.join(stg, 'manifest.txt'), readFileSync(path.join(stg, 'manifest.txt'), 'utf8').replace(/^source_env=prod$/m, 'source_env=staging'));
    encrypt(stg, path.join(work, 'staging/backup.tar.age'), goodKey);
    copyFileSync(path.join(stg, 'manifest.txt'), path.join(work, 'staging/manifest.txt'));

    // backup แบบเก่า (ก่อน 2026-11-29): ไม่มี checksum / เวอร์ชัน / migration ใน manifest, ไม่มีสำเนา manifest นอก .age (เหมือน artifact ของ workflow)
    const old = path.join(work, 'bk-old');
    execFileSync('cp', ['-R', bk, old]);
    rmSync(path.join(old, 'source-checksums.txt'));
    const manifest = readFileSync(path.join(old, 'manifest.txt'), 'utf8').split('\n')
        .filter((l) => !/^(checksum_tables|source_env|app_|latest_migration|migrations_applied)/.test(l)).join('\n');
    writeFileSync(path.join(old, 'manifest.txt'), manifest);
    encrypt(old, path.join(work, 'old/backup.tar.age'), goodKey);
}, 240_000);

afterAll(() => {
    spawnSync('docker', ['rm', '-f', '-v', SOURCE]);
    if (work) rmSync(work, {recursive: true, force: true});
});

describe('make restore-test catches a bad backup (Docker fixture)', () => {
    it('passes an untouched backup and asks nothing when every flag is given', () => {
        const {status, out} = restore({});
        expect(out).toMatch(/PASS\s+table content checksums match backup time/);
        expect(out).toMatch(new RegExp(`PASS\\s+migration version matches ${TAG}`));
        expect(out).toContain('ผ่าน');
        expect(status).toBe(0);
    });

    it('fails naming the table when one row is changed after restore', () => {
        const {status, out} = restore({RESTORE_TEST_AFTER_RESTORE_SQL: `update users."Profile" set "firstName" = 'tampered' where id = 'p5'`});
        expect(out).toMatch(/FAIL\s+content differs from backup time: users\.Profile\n/);
        expect(out).not.toMatch(/FAIL\s+row counts/); // จำนวนแถวเท่าเดิม — จับได้เพราะ checksum เท่านั้น
        expect(status).toBe(1);
    });

    it('fails when one row is deleted after restore', () => {
        const {status, out} = restore({RESTORE_TEST_AFTER_RESTORE_SQL: `delete from billing."Invoice" where id = 'i7'`});
        expect(out).toMatch(/FAIL\s+.*billing\.Invoice/);
        expect(out).toMatch(/FAIL\s+content differs from backup time: billing\.Invoice\n/);
        expect(status).toBe(1);
    });

    it('fails with "cannot decrypt" for the wrong key, before any container is created', () => {
        const before = restoreContainers();
        const {status, out} = restore({KEY_FILE: wrongKey});
        expect(out).toContain('cannot decrypt');
        expect(status).not.toBe(0);
        expect(restoreContainers()).toEqual(before);
    });

    it('warns, not fails, for an old manifest without checksums, and needs the version for the migration check', () => {
        const noVersion = restore({FILE: path.join(work, 'old')});
        expect(noVersion.out).toContain('VERSION=');
        expect(noVersion.status).not.toBe(0);

        const {status, out} = restore({FILE: path.join(work, 'old'), VERSION: TAG});
        expect(out).toMatch(/WARN\s+backup predates source-checksums\.txt/);
        expect(out).toMatch(new RegExp(`PASS\\s+migration version matches ${TAG}`));
        expect(status).toBe(0);
    });

    it('refuses a restore target that points at a dev/staging/prod host, before creating a container', () => {
        const before = restoreContainers();
        const envDir = mkdtempSync(path.join(work, 'env-'));
        writeFileSync(path.join(envDir, '.env.prod'), 'DIRECT_URL=postgresql://postgres:x@127.0.0.1:47555/postgres\n');
        const collides = restore({RESTORE_TEST_ENV_DIR: envDir, RESTORE_TEST_PORT: '47555'});
        expect(collides.out).toMatch(/127\.0\.0\.1:47555 is the database of .*\.env\.prod DIRECT_URL — refusing/);
        expect(collides.status).not.toBe(0);

        const remote = restore({DOCKER_HOST: 'tcp://192.0.2.10:2376'});
        expect(remote.out).toMatch(/is not this machine/);
        expect(remote.status).not.toBe(0);
        expect(restoreContainers()).toEqual(before);
    });
});

// ทุกไฟล์ใต้ dir (รวม hidden) — สำหรับตรวจว่าค่าที่ถอดแล้วไม่ลง disk
const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
});

describe('make restore-test SHOW_PII=1 (Docker fixture)', () => {
    const showPii = (env: Record<string, string>) => restore({PII: '1', SHOW_PII: '1', RESTORE_TEST_PII_ENV_DIR: piiEnvDir, ...env});

    it('staging backup: prints workspace and the full decrypted name and phone (S2b — no room column)', () => {
        const {status, out} = showPii({FILE: path.join(work, 'staging')});
        expect(out).toMatch(/PASS|WARN/);
        expect(out).toContain('Decrypted samples (staging — full value');
        expect(out).toContain('1) workspace n1  name สมชาย ใจดี  phone 0812345671');
        expect(out).toContain('3) workspace n3  name Johnathan Smith  phone 0812345673');
        expect(status).toBe(0);
    });

    it('prod backup: masks names to first/last character and phones to the last 3 digits', () => {
        const {status, out} = showPii({});
        expect(out).toContain('Decrypted samples (prod — masked');
        expect(out).toContain('1) workspace n1  name ส***ย ใ*ดี  phone *******671');
        expect(out).toContain('3) workspace n3  name J*******n S***h  phone *******673');
        for (const secret of SECRETS) expect(out).not.toContain(secret);
        expect(status).toBe(0);
    });

    it('never writes the decrypted values to disk or the summary', () => {
        const tmp = mkdtempSync(path.join(work, 'tmp-'));
        const copy = mkdtempSync(path.join(work, 'workcopy-'));
        const {status, out} = showPii({FILE: path.join(work, 'staging'), TMPDIR: tmp, RESTORE_TEST_WORK_COPY: copy});
        expect(out).toContain('name สมชาย ใจดี'); // แสดงจริงใน terminal
        const files = [...filesUnder(copy), ...filesUnder(tmp), ...filesUnder(path.join(work, 'staging'))];
        expect(files.some((f) => f.endsWith('pii-group.json'))).toBe(true); // copy ได้จริง ไม่ใช่โฟลเดอร์ว่าง
        for (const file of files) {
            const text = readFileSync(file).toString('utf8');
            for (const secret of SECRETS) expect(text.includes(secret), `${secret} in ${file}`).toBe(false);
        }
        const summary = out.slice(out.indexOf('[restore-test] restore (app.dump) took'));
        for (const secret of SECRETS) expect(summary).not.toContain(secret);
        expect(status).toBe(0);
    });

    it('refuses SHOW_PII=1 with PII=0, or when the backup does not record its environment — before creating a container', () => {
        const before = restoreContainers();
        const noPii = restore({SHOW_PII: '1', PII: '0'});
        expect(noPii.out).toContain('SHOW_PII=1 needs PII=1');
        expect(noPii.status).not.toBe(0);
        const unknownEnv = showPii({FILE: path.join(work, 'old'), VERSION: TAG});
        expect(unknownEnv.out).toContain("SHOW_PII=1 needs the backup's environment");
        expect(unknownEnv.status).not.toBe(0);
        expect(restoreContainers()).toEqual(before);
    });
});
