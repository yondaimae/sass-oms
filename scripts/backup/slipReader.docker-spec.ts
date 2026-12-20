import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {execFileSync, spawnSync} from 'child_process';
import {readFileSync} from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

// พิสูจน์ create-slip-reader.sql กับ schema storage แบบเดียวกับ Supabase (objects/buckets เปิด RLS, Storage API ต่อเป็น authenticator
// แล้ว `set role` ตาม role ใน JWT): slip_reader อ่านได้เฉพาะ platFormSlip (S2b — slips ของหอถูกถอดออก) เขียน/ลบไม่ได้ แม้มี policy `to public` ของ bucket อื่นค้างอยู่
// ตัว Storage API จริง (S3 + session token) ตรวจบน staging ด้วย slips-probe.sh — docs/feature/ops/slip-files-backup.md
// รัน: pnpm test:backup
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SQL = path.join(ROOT, 'scripts/backup/create-slip-reader.sql');
const PG = `dorm-slipreader-${process.pid}`;
const AUTH_PW = 'authenticator-fixture';

const sh = (cmd: string, args: string[], input?: string) => execFileSync(cmd, args, {encoding: 'utf8', input});
const admin = (sql: string) => sh('docker', ['exec', '-i', PG, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-At'], sql);
// เหมือน Storage API: ต่อเป็น authenticator แล้ว set role ตาม JWT
const asStorage = (sql: string, role = 'slip_reader') => spawnSync('docker', ['exec', '-i', '-e', `PGPASSWORD=${AUTH_PW}`, PG,
    'psql', '-h', '127.0.0.1', '-U', 'authenticator', '-d', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'],
{encoding: 'utf8', input: `set role ${role};\n${sql}`});

const FIXTURE = `
create role authenticator noinherit login password '${AUTH_PW}';
create role anon nologin; create role authenticated nologin;
grant anon, authenticated to authenticator;
create schema storage;
create table storage.buckets(id text primary key, name text not null, public boolean not null default false);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, metadata jsonb);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects, storage.buckets to anon, authenticated;
-- policy เก่าแบบ "to public" ของ bucket อื่น — ต้องไม่ทำให้ slip_reader เห็น/เขียน avatars ได้
create policy "public read avatars" on storage.objects for select using (bucket_id = 'avatars');
create policy "public upload avatars" on storage.objects for insert with check (bucket_id = 'avatars');
create policy "public list buckets" on storage.buckets for select using (true);
insert into storage.buckets(id, name) values ('slips','slips'), ('platFormSlip','platFormSlip'), ('avatars','avatars'), ('workspace','workspace');
insert into storage.objects(bucket_id, name) select 'slips', 'payments/ws/'||g||'.jpg' from generate_series(1,3) g;
insert into storage.objects(bucket_id, name) select 'platFormSlip', 'plan-purchases/ws/'||g||'.jpg' from generate_series(1,2) g;
insert into storage.objects(bucket_id, name) select 'avatars', 'avatars/u/'||g||'.jpg' from generate_series(1,4) g;
insert into storage.objects(bucket_id, name) values ('workspace', 'logos/ws/logo.png');
`;

beforeAll(() => {
    sh('docker', ['info']); // ไม่มี Docker = fail (ห้าม skip)
    sh('docker', ['run', '-d', '--rm', '--name', PG, '-e', 'POSTGRES_PASSWORD=fixture-only', 'postgres:17']);
    for (let i = 0; i < 60; i++) {
        if (spawnSync('docker', ['exec', PG, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-Atc', 'select 1']).status === 0) break;
        spawnSync('sleep', ['1']);
    }
    admin(FIXTURE);
    admin(readFileSync(SQL, 'utf8'));
    admin(readFileSync(SQL, 'utf8')); // รันซ้ำได้
}, 240_000);

afterAll(() => {
    spawnSync('docker', ['rm', '-f', '-v', PG]);
});

describe('create-slip-reader.sql — Rule A: read-only, platFormSlip only (Docker Postgres 17)', () => {
    it('the Storage connection can switch to slip_reader and sees only the plan-slip bucket (not the removed dorm slips)', () => {
        const r = asStorage(`select bucket_id || ' ' || count(*) from storage.objects group by bucket_id order by 1;`);
        expect(r.status, r.stderr).toBe(0);
        expect(r.stdout.trim().split('\n')).toEqual(['platFormSlip 2']);
    });

    it('bucket listing shows only the plan-slip bucket despite a "list all buckets" policy for everyone', () => {
        const r = asStorage(`select id from storage.buckets order by 1;`);
        expect(r.stdout.trim().split('\n')).toEqual(['platFormSlip']);
    });

    it.each([
        ['upload into platFormSlip', `insert into storage.objects(bucket_id, name) values ('platFormSlip', 'x.jpg')`],
        ['upload into avatars (public upload policy)', `insert into storage.objects(bucket_id, name) values ('avatars', 'x.jpg')`],
        ['overwrite a slip', `update storage.objects set name = 'x' where bucket_id = 'platFormSlip'`],
        ['delete a slip', `delete from storage.objects where bucket_id = 'platFormSlip'`],
        ['empty the table', `truncate storage.objects`],
        ['create a bucket', `insert into storage.buckets(id, name) values ('evil', 'evil')`],
        ['drop the policy', `drop policy "backup: slip_reader reads slip buckets" on storage.objects`],
    ])('cannot %s', (_name, sql) => {
        const r = asStorage(`${sql};`);
        expect(r.status).not.toBe(0);
        expect(r.stderr).toMatch(/permission denied|must be owner/);
    });

    // (SET ROLE ตรวจกับ session user = authenticator จึงไม่มีความหมายที่จะทดสอบ anon → slip_reader: client ของ API สั่ง SET ROLE เองไม่ได้
    //  role มาจาก JWT ที่ต้องเซ็นด้วย JWT secret เท่านั้น)
    it('cannot log in directly with the role', () => {
        const login = spawnSync('docker', ['exec', PG, 'psql', '-h', '127.0.0.1', '-U', 'slip_reader', '-d', 'postgres', '-Atc', 'select 1'], {encoding: 'utf8'});
        expect(login.status).not.toBe(0);
        expect(login.stderr).toMatch(/not permitted to log in/);
    });

    it('slip data is unchanged after all the attempts', () => {
        expect(admin(`select count(*) from storage.objects;`).trim()).toBe('10');
        expect(admin(`select count(*) from storage.buckets;`).trim()).toBe('4');
    });
});
