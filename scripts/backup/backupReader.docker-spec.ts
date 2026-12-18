import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {execFileSync, spawnSync} from 'child_process';
import {mkdtempSync, readFileSync, rmSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

// พิสูจน์ว่า role ที่ create-backup-reader.sql สร้าง (1) backup ได้ครบด้วย backup-db.sh จริง แม้ตารางเปิด RLS (2) เขียนอะไรไม่ได้เลย
// แม้ปิด read-only ของ session เอง — Postgres 17 ธรรมดาใน Docker (สิทธิ์เฉพาะของ Supabase ต้องตรวจบน staging อีกครั้ง)
// รัน: pnpm test:backup — docs/feature/ops/weekly-backup-no-approval.md
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BACKUP = path.join(ROOT, 'scripts/backup/backup-db.sh');
const SQL = path.join(ROOT, 'scripts/backup/create-backup-reader.sql');
const SOURCE = `dorm-bkreader-${process.pid}`;
const PORT = 41000 + (process.pid % 9000);
const ADMIN_PW = 'fixture-only';
const READER_PW = 'reader-fixture-password-0123456789abcdef';

let work: string;
const sh = (cmd: string, args: string[], input?: string) => execFileSync(cmd, args, {cwd: ROOT, encoding: 'utf8', input});
const admin = (sql: string) => sh('docker', ['exec', '-i', SOURCE, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], sql);
const asReader = (sql: string) => spawnSync('docker', ['exec', '-i', '-e', `PGPASSWORD=${READER_PW}`, SOURCE,
    'psql', '-h', '127.0.0.1', '-U', 'backup_reader', '-d', 'postgres', '-X', '-q', '-v', 'ON_ERROR_STOP=1'], {encoding: 'utf8', input: sql});

const FIXTURE = [
    'create schema users; create schema logger; create schema tenant; create schema rooms; create schema billing; create schema meter; create schema auth;',
    `create table public._prisma_migrations(id text primary key, migration_name text, finished_at timestamptz, rolled_back_at timestamptz);`,
    `insert into public._prisma_migrations values ('1', '20261121090000_plan_purchase_receipt', now(), null);`,
    `create table users."Profile"(id text primary key, "firstName" text); insert into users."Profile" select 'p'||g, 'n'||g from generate_series(1,20) g;`,
    // RLS เปิดแต่ไม่มี policy (แบบที่ปิด Data API ไว้) — role ที่ไม่ bypassrls จะเห็น 0 แถว / pg_dump error
    `create table billing."Invoice"(id text primary key, total numeric(12,2)); insert into billing."Invoice" select 'i'||g, g from generate_series(1,8) g;`,
    `alter table billing."Invoice" enable row level security;`,
    `create sequence tenant.seq; create table tenant."Tenant"(id int primary key default nextval('tenant.seq'), name text); insert into tenant."Tenant"(name) values ('a'),('b');`,
    'create table auth.users(id uuid primary key, email text); create table auth.identities(id uuid primary key, user_id uuid);',
    `insert into auth.users select gen_random_uuid(), 'u'||g||'@example.test' from generate_series(1,3) g; insert into auth.identities select gen_random_uuid(), id from auth.users;`,
].join('\n');

const createReader = (password: string) => readFileSync(SQL, 'utf8').replaceAll('<PASTE-GENERATED-PASSWORD>', password);

beforeAll(() => {
    sh('docker', ['info']); // ไม่มี Docker = fail (ห้าม skip)
    work = mkdtempSync(path.join(tmpdir(), 'dorm-bkreader-spec-'));
    sh('docker', ['run', '-d', '--rm', '--name', SOURCE, '-e', `POSTGRES_PASSWORD=${ADMIN_PW}`, '-p', `127.0.0.1:${PORT}:5432`, 'postgres:17']);
    for (let i = 0; i < 60; i++) {
        if (spawnSync('docker', ['exec', SOURCE, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-Atc', 'select 1']).status === 0) break;
        spawnSync('sleep', ['1']);
    }
    admin(FIXTURE);
    admin(createReader(READER_PW));
    admin(createReader(READER_PW)); // idempotent — รันซ้ำ (หมุนรหัสผ่าน) ต้องไม่ error
}, 240_000);

afterAll(() => {
    spawnSync('docker', ['rm', '-f', '-v', SOURCE]);
    if (work) rmSync(work, {recursive: true, force: true});
});

describe('create-backup-reader.sql (Docker Postgres 17)', () => {
    it('refuses to run with the placeholder or a short password', () => {
        for (const pw of ['<PASTE-GENERATED-PASSWORD>', 'short']) {
            const r = spawnSync('docker', ['exec', '-i', SOURCE, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
                {encoding: 'utf8', input: createReader(pw)});
            expect(r.status).not.toBe(0);
            expect(r.stderr).toMatch(/32/);
        }
    });

    it('backup-db.sh succeeds as backup_reader, including the RLS table and auth accounts', () => {
        const out = path.join(work, 'bk');
        const r = spawnSync('bash', [BACKUP, out], {
            cwd: ROOT, encoding: 'utf8',
            env: {PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: tmpdir(), PGSSLMODE: 'disable',
                DB_URL: `postgresql://backup_reader:${READER_PW}@host.docker.internal:${PORT}/postgres`} as unknown as NodeJS.ProcessEnv,
        });
        expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
        const counts = readFileSync(path.join(out, 'restored-counts.txt'), 'utf8');
        expect(counts).toMatch(/billing\.Invoice\s*\|?\s*8/);
        expect(counts).toMatch(/users\.Profile\s*\|?\s*20/);
        expect(readFileSync(path.join(out, 'source-auth-counts.txt'), 'utf8')).toMatch(/^auth\.users 3$/m);
    });

    it.each([
        ['insert', `insert into users."Profile" values ('x', 'x')`],
        ['update', `update users."Profile" set "firstName" = 'x'`],
        ['delete', `delete from billing."Invoice"`],
        ['truncate', `truncate auth.users`],
        ['create table', `create table public.evil(id int)`],
        ['drop table', `drop table tenant."Tenant"`],
        ['nextval', `select nextval('tenant.seq')`],
        ['grant itself more', `grant pg_write_all_data to backup_reader`],
    ])('cannot %s even after turning session read-only off', (_name, sql) => {
        const r = asReader(`set default_transaction_read_only = off;\nbegin read write;\n${sql};\ncommit;`);
        expect(r.status, r.stdout).not.toBe(0);
        expect(r.stderr).toMatch(/permission denied|must be owner|must have admin option/);
    });

    it('data is unchanged after all the write attempts', () => {
        expect(admin('\\pset tuples_only on\nselect count(*) from users."Profile";').trim()).toBe('20');
        expect(admin('\\pset tuples_only on\nselect count(*) from billing."Invoice";').trim()).toBe('8');
    });
});
