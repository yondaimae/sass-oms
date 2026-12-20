import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {execFileSync, spawnSync} from 'child_process';
import {createHmac, randomBytes} from 'crypto';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

// backup-slips.sh / slips-restore-check.sh / slips-probe.sh กับ S3 จริง (moto ใน Docker) — ใช้ aws-cli image เดียวกับ workflow
// moto ไม่บังคับสิทธิ์ → ทดสอบได้ว่า probe "จับ" token ที่เขียนได้/อ่าน bucket อื่นได้ (ฝั่งผ่านตรวจบน staging) — docs/feature/ops/slip-files-backup.md
// รัน: pnpm test:backup
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BACKUP = path.join(ROOT, 'scripts/backup/backup-slips.sh');
const CHECK = path.join(ROOT, 'scripts/backup/slips-restore-check.sh');
const PROBE = path.join(ROOT, 'scripts/backup/slips-probe.sh');
const AWS_IMAGE = 'amazon/aws-cli:2.22.0';
const S3 = `dorm-slips-s3-${process.pid}`;
const PORT = 42000 + (process.pid % 9000);
const ENDPOINT = `http://host.docker.internal:${PORT}`;

let work: string;
let key: string;
const files: Record<string, Buffer> = {
    // bucket สลิปค่าเช่าเดิมของหอ — S2b ถอดออกจาก backup แล้ว: ต้องไม่ถูก copy และ probe ต้องรายงานว่าอ่านได้ = FAIL
    'slips/payments/ws-1/2026-11-a.jpg': randomBytes(2048),
    'slips/payments/ws-1/2026-11-b.png': randomBytes(512),
    'slips/payments/ws-2/deep/c.jpg': randomBytes(4096),
    'platFormSlip/plan-purchases/ws-1/p1.jpg': randomBytes(1024),
    'platFormSlip/plan-purchases/ws-2/p2.pdf': randomBytes(3000),
    'avatars/avatars/u-1/me.jpg': randomBytes(100),
};

const b64url = (s: string) => Buffer.from(s).toString('base64url');
const token = () => {
    const now = Math.floor(Date.now() / 1000);
    const head = `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify({iss: 'supabase', ref: 'abcdefghijklmnopqrst', role: 'slip_reader', iat: now, exp: now + 100 * 86400}))}`;
    return `${head}.${createHmac('sha256', 'x'.repeat(40)).update(head).digest('base64url')}`;
};
const env = (extra: Record<string, string> = {}) => ({
    PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: tmpdir(),
    SLIPS_READ_TOKEN: token(), SLIPS_ANON_KEY: 'anon-fixture', SLIPS_S3_REGION: 'us-east-1', SLIPS_S3_ENDPOINT: ENDPOINT, SOURCE_ENV: 'staging',
    ...extra,
}) as unknown as NodeJS.ProcessEnv;
const run = (script: string, args: string[], extra: Record<string, string> = {}) => {
    const r = spawnSync('bash', [script, ...args], {cwd: ROOT, encoding: 'utf8', input: '', env: env(extra)});
    return {status: r.status, out: `${r.stdout}\n${r.stderr}`};
};
// aws ฝั่ง admin สำหรับเตรียม fixture (moto รับทุก key)
const awsAdmin = (...args: string[]) => execFileSync('docker', ['run', '--rm', '-v', `${work}:/w`,
    '-e', 'AWS_ACCESS_KEY_ID=admin', '-e', 'AWS_SECRET_ACCESS_KEY=admin', '-e', 'AWS_DEFAULT_REGION=us-east-1',
    '-e', 'AWS_CONFIG_FILE=/w/aws-config', AWS_IMAGE, '--endpoint-url', ENDPOINT, ...args], {encoding: 'utf8'});
const objectKeys = (bucket: string) => JSON.parse(awsAdmin('s3api', 'list-objects-v2', '--bucket', bucket, '--output', 'json', '--query', 'Contents[].Key') || 'null') ?? [];

function pack(dir: string, out: string) {
    const recipient = execFileSync('age-keygen', ['-y', key], {encoding: 'utf8'}).trim();
    execFileSync('bash', ['-o', 'pipefail', '-c', 'tar -C "$1" -cf - . | age -r "$2" -o "$3"', '_', dir, recipient, out]);
}

beforeAll(() => {
    execFileSync('docker', ['info']); // ไม่มี Docker = fail (ห้าม skip)
    work = mkdtempSync(path.join(tmpdir(), 'dorm-slips-docker-'));
    key = path.join(work, 'age.key');
    execFileSync('age-keygen', ['-o', key]);
    writeFileSync(path.join(work, 'aws-config'), '[default]\ns3 =\n  addressing_style = path\n');
    execFileSync('docker', ['run', '-d', '--rm', '--name', S3, '-p', `127.0.0.1:${PORT}:5000`, 'motoserver/moto:5.0.20']);
    for (let i = 0; i < 60; i++) {
        if (spawnSync('curl', ['-sf', `http://127.0.0.1:${PORT}/moto-api/`]).status === 0) break;
        spawnSync('sleep', ['1']);
    }
    for (const bucket of ['slips', 'platFormSlip', 'avatars']) awsAdmin('s3api', 'create-bucket', '--bucket', bucket);
    for (const [name, content] of Object.entries(files)) {
        const local = path.join(work, 'fixture', name);
        mkdirSync(path.dirname(local), {recursive: true});
        writeFileSync(local, content);
        const [bucket, ...rest] = name.split('/');
        awsAdmin('s3', 'cp', `/w/fixture/${name}`, `s3://${bucket}/${rest.join('/')}`, '--only-show-errors');
    }
}, 240_000);

afterAll(() => {
    spawnSync('docker', ['rm', '-f', '-v', S3]);
    if (work) rmSync(work, {recursive: true, force: true});
});

describe('backup-slips.sh — Rule B: a slip backup is complete or it fails', () => {
    it('copies every file of platFormSlip (and nothing from other buckets, incl. the removed dorm slips) with a checksum manifest', () => {
        const out = path.join(work, 'bk-ok');
        const r = run(BACKUP, [out]);
        expect(r.status, r.out).toBe(0);
        const manifest = readFileSync(path.join(out, 'manifest.txt'), 'utf8');
        expect(manifest).not.toMatch(/^bucket\.slips\./m);
        expect(manifest).toMatch(/^bucket\.platFormSlip\.files=2$/m);
        expect(manifest).toMatch(/^total_files=2$/m);
        expect(manifest).toMatch(/^token_days_left=(99|100)$/m);
        expect(manifest).not.toMatch(/ws-1|\.jpg/); // manifest (ที่ขึ้น summary) ไม่มีชื่อไฟล์
        for (const [name, content] of Object.entries(files)) {
            if (name.startsWith('avatars/') || name.startsWith('slips/')) continue;
            expect(readFileSync(path.join(out, 'files', name)).equals(content), name).toBe(true);
        }
        expect(() => readFileSync(path.join(out, 'files/avatars/avatars/u-1/me.jpg'))).toThrow();
        expect(() => readFileSync(path.join(out, 'files/slips/payments/ws-1/2026-11-a.jpg'))).toThrow();
        expect(readFileSync(path.join(out, 'sha256sums.txt'), 'utf8').trim().split('\n')).toHaveLength(2);
    });

    it('fails naming the bucket when a listed file was not copied', () => {
        const r = run(BACKUP, [path.join(work, 'bk-miss')], {SLIPS_TEST_AFTER_COPY: 'rm "$1/files/platFormSlip/plan-purchases/ws-2/p2.pdf"'});
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/platFormSlip: 2 objects listed, 1 copied/);
    });

    it('fails when a bucket has files but nothing was copied', () => {
        const r = run(BACKUP, [path.join(work, 'bk-none')], {SLIPS_TEST_AFTER_COPY: 'rm -rf "$1/files/platFormSlip"'});
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/platFormSlip: 2 objects listed, 0 copied/);
    });

    it('refuses a token that is not slip_reader before touching S3', () => {
        const r = run(BACKUP, [path.join(work, 'bk-role')], {SLIPS_READ_TOKEN: 'a.b.c'});
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/::error::/);
    });
});

describe('slips-restore-check.sh — Rule C: a decrypted slip backup matches its checksums', () => {
    it('passes an untouched backup', () => {
        pack(path.join(work, 'bk-ok'), path.join(work, 'ok.tar.age'));
        const r = run(CHECK, [path.join(work, 'ok.tar.age'), key]);
        expect(r.status, r.out).toBe(0);
        expect(r.out).toMatch(/PASS.*2 files/);
    });

    it('fails when one file differs from the manifest sha256', () => {
        const bad = path.join(work, 'bk-bad');
        execFileSync('cp', ['-R', path.join(work, 'bk-ok'), bad]);
        writeFileSync(path.join(bad, 'files/platFormSlip/plan-purchases/ws-1/p1.jpg'), 'tampered');
        pack(bad, path.join(work, 'bad.tar.age'));
        const r = run(CHECK, [path.join(work, 'bad.tar.age'), key]);
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/FAIL/);
    });

    it('fails when a file is missing from the archive', () => {
        const gone = path.join(work, 'bk-gone');
        execFileSync('cp', ['-R', path.join(work, 'bk-ok'), gone]);
        rmSync(path.join(gone, 'files/platFormSlip/plan-purchases/ws-2/p2.pdf'));
        pack(gone, path.join(work, 'gone.tar.age'));
        expect(run(CHECK, [path.join(work, 'gone.tar.age'), key]).status).not.toBe(0);
    });

    it('fails with the wrong key', () => {
        const wrong = path.join(work, 'wrong.key');
        execFileSync('age-keygen', ['-o', wrong]);
        expect(run(CHECK, [path.join(work, 'ok.tar.age'), wrong]).status).not.toBe(0);
    });
});

describe('slips-probe.sh — Rule A on the real Storage API: the probe flags a token that can do more than read slips', () => {
    it('fails listing the problems when the credentials can read other buckets and write (moto allows everything)', () => {
        const r = run(PROBE, []);
        expect(r.status).not.toBe(0);
        expect(r.out).not.toMatch(/list slips/);
        expect(r.out).toMatch(/PASS\s+list platFormSlip/);
        expect(r.out).toMatch(/FAIL\s+avatars is readable/);
        expect(r.out).toMatch(/FAIL\s+slips is readable/); // bucket เดิมของหอ — token ต้องอ่านไม่ได้
        expect(r.out).not.toMatch(/upload into slips/);
        expect(r.out).toMatch(/FAIL\s+upload into platFormSlip was allowed/);
    });

    it('removes its probe objects so the slip buckets are left as they were', () => {
        expect(objectKeys('platFormSlip').filter((k: string) => k.includes('backup-probe'))).toEqual([]);
        expect(objectKeys('platFormSlip')).toHaveLength(2);
        expect(objectKeys('slips')).toHaveLength(3); // probe ไม่แตะ bucket เดิมของหอ
    });
});

describe('backup-slips.sh — a slip bucket the token cannot reach fails the backup', () => {
    it('fails when platFormSlip does not exist / is not visible', () => {
        for (const k of objectKeys('platFormSlip')) awsAdmin('s3', 'rm', `s3://platFormSlip/${k}`, '--only-show-errors');
        awsAdmin('s3api', 'delete-bucket', '--bucket', 'platFormSlip');
        const r = run(BACKUP, [path.join(work, 'bk-nobucket')]);
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/platFormSlip/);
    });
});
