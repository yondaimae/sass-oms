import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {spawnSync} from 'child_process';
import {createHmac} from 'crypto';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

// docs/feature/ops/slip-files-backup.md — backup ไฟล์สลิป (slips + platFormSlip) ด้วย token อ่านอย่างเดียว:
// token ต้องเป็น role slip_reader (Rule E), หมดอายุต้องไม่เงียบ (Rule F), ผลของ 2 job ตัดสินแจ้งเตือนถูก (Rule G)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOKEN = path.join(ROOT, 'scripts/backup/slips-token.sh');
const MINT = path.join(ROOT, 'scripts/backup/mint-slip-token.sh');
const NOTIFY = path.join(ROOT, 'scripts/backup/backup-notify.sh');
const ALERT = path.join(ROOT, 'scripts/backup/backup-alert.sh');
const REF = 'abcdefghijklmnopqrst';
const SECRET = 'test-jwt-secret-that-is-long-enough-0123456789';
const RUN_URL = 'https://github.com/yondaimae/codeNormal-dorm/actions/runs/987654';
const NOW = 1_800_000_000; // epoch วินาที (2027-01-15)
const DAY = 86_400;

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');
const jwt = (payload: Record<string, unknown>, secret = SECRET, header: Record<string, unknown> = {alg: 'HS256', typ: 'JWT'}) => {
    const head = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
    return `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
};
const slipToken = (over: Record<string, unknown> = {}) =>
    jwt({iss: 'supabase', ref: REF, role: 'slip_reader', iat: NOW - DAY, exp: NOW + 200 * DAY, ...over});

let work: string;
beforeEach(() => {
    work = mkdtempSync(path.join(tmpdir(), 'dorm-slips-spec-'));
});
afterEach(() => rmSync(work, {recursive: true, force: true}));

const run = (script: string, args: string[], env: Record<string, string>, input = '') => {
    const result = spawnSync('bash', [script, ...args], {
        encoding: 'utf8',
        input,
        env: {PATH: process.env.PATH!, HOME: process.env.HOME!, ...env} as unknown as NodeJS.ProcessEnv,
    });
    return {status: result.status, stdout: result.stdout, out: `${result.stdout}\n${result.stderr}`};
};

describe('slips-token.sh — Rule E: the slip backup only runs with a slip_reader token', () => {
    const token = (cmd: string, value: string) => run(TOKEN, [cmd], {SLIPS_READ_TOKEN: value, NOW: String(NOW)});

    it('reports the days left and the project ref of a valid slip_reader token', () => {
        expect(token('days-left', slipToken()).stdout.trim()).toBe('200');
        expect(token('ref', slipToken()).stdout.trim()).toBe(REF);
    });

    it.each([
        ['a service_role key (full access)', slipToken({role: 'service_role'})],
        ['the anon key', slipToken({role: 'anon'})],
        ['an authenticated user session', slipToken({role: 'authenticated'})],
    ])('refuses %s', (_name, value) => {
        const r = token('days-left', value);
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/::error::.*slip_reader/);
    });

    it('fails loudly once the token has expired', () => {
        const r = token('days-left', slipToken({exp: NOW - 60}));
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/::error::.*expired.*slip-files-backup\.md/);
    });

    it.each([
        ['empty', ''],
        ['not a JWT', 'abc.def'],
        ['no exp', slipToken({exp: undefined})],
        ['a bad project ref', slipToken({ref: 'Not-A-Ref'})],
    ])('refuses a token that is %s', (_name, value) => {
        expect(token('days-left', value).status).not.toBe(0);
    });
});

describe('mint-slip-token.sh — Rule E/F: the minted token is a slip_reader token that expires', () => {
    const mint = (args: string[], secret = SECRET) => run(MINT, args, {NOW: String(NOW)}, `${secret}\n`);
    const payloadOf = (t: string) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8'));

    it('signs an HS256 slip_reader token for the project, valid for 365 days by default', () => {
        const r = mint(['--ref', REF]);
        expect(r.status, r.out).toBe(0);
        const t = r.stdout.trim().split('\n').pop()!;
        const [head, body, sig] = t.split('.');
        expect(createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')).toBe(sig);
        expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({alg: 'HS256', typ: 'JWT'});
        expect(payloadOf(t)).toEqual({iss: 'supabase', ref: REF, role: 'slip_reader', iat: NOW, exp: NOW + 365 * DAY});
        // ตัวตรวจของ workflow ยอมรับ token ที่ mint ได้
        expect(run(TOKEN, ['days-left'], {SLIPS_READ_TOKEN: t, NOW: String(NOW)}).stdout.trim()).toBe('365');
    });

    it('never prints the JWT secret', () => {
        expect(mint(['--ref', REF]).out).not.toContain(SECRET);
    });

    it.each([
        ['a bad ref', ['--ref', 'nope'], SECRET],
        ['a short secret', ['--ref', REF], 'short'],
        ['more than 366 days', ['--ref', REF, '--days', '400'], SECRET],
        ['zero days', ['--ref', REF, '--days', '0'], SECRET],
    ])('refuses %s', (_name, args, secret) => {
        const r = mint(args, secret);
        expect(r.status).not.toBe(0);
        expect(r.stdout).not.toMatch(/^ey/m);
    });
});

describe('backup-notify.sh — Rule G: the results of both jobs decide the alert', () => {
    let log: string;
    const fakeGh = () => {
        const bin = path.join(work, 'bin');
        log = path.join(work, 'gh.log');
        mkdirSync(bin, {recursive: true});
        writeFileSync(path.join(bin, 'gh'), [
            '#!/usr/bin/env bash',
            'line=""; for a in "$@"; do line="$line $(printf "%s" "$a" | base64 | tr -d "\\n")"; done; echo "$line" >> "$GH_LOG"',
            'if [ "$1 $2" = "issue list" ]; then [ -n "$FAKE_OPEN" ] && printf "%s\\n" $FAKE_OPEN; fi',
            'exit 0',
        ].join('\n'));
        chmodSync(path.join(bin, 'gh'), 0o755);
        return {PATH: `${bin}:${process.env.PATH}`, GH_LOG: log, FAKE_OPEN: '', ALERT_DATE: '2027-01-15T02:00Z'};
    };
    const issueCalls = (): string[][] => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [])
        .map((l) => l.trim().split(' ').map((a) => Buffer.from(a, 'base64').toString('utf8')))
        .filter((c) => c[0] === 'issue' && c[1] !== 'list');
    const notify = (backup: string, slips: string, days: string) =>
        run(NOTIFY, [], {...fakeGh(), BACKUP_RESULT: backup, SLIPS_RESULT: slips, TOKEN_DAYS_LEFT: days, RUN_URL});
    const opened = () => {
        const c = issueCalls().find((x) => x[1] === 'create');
        return c ? c[c.indexOf('--body') + 1].split('\n')[0] : undefined;
    };

    it.each([
        ['failure', 'success', '200', 'kind: failed'],
        ['success', 'failure', '200', 'kind: failed'],
        ['cancelled', 'success', '200', 'kind: cancelled'],
        ['success', 'cancelled', '', 'kind: cancelled'],
        ['failure', 'cancelled', '', 'kind: failed'],
        ['success', 'skipped', '', 'kind: failed'],
        ['success', 'success', '30', 'kind: token-expiring'],
        ['success', 'success', '1', 'kind: token-expiring'],
        ['success', 'success', '', 'kind: failed'],
        ['success', 'success', 'abc', 'kind: failed'],
    ])('backup=%s slips=%s days=%s → %s', (backup, slips, days, kind) => {
        const r = notify(backup, slips, days);
        expect(r.status, r.out).toBe(0);
        expect(opened()).toBe(kind);
        expect(issueCalls().some((c) => c[1] === 'close')).toBe(false);
    });

    it('closes alerts only when both jobs succeeded and the token has more than 30 days left', () => {
        const env = {...fakeGh(), FAKE_OPEN: '4', BACKUP_RESULT: 'success', SLIPS_RESULT: 'success', TOKEN_DAYS_LEFT: '31', RUN_URL};
        run(NOTIFY, [], env);
        expect(issueCalls().filter((c) => c[1] === 'close').map((c) => c[2])).toEqual(['4']);
    });
});

describe('backup-alert.sh — Rule F: the token alert says how to renew, nothing else', () => {
    it('token-expiring body is kind, date, run link and the renew doc', () => {
        const bin = path.join(work, 'bin');
        const log = path.join(work, 'gh.log');
        mkdirSync(bin);
        writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env bash\nfor a in "$@"; do printf "%s\\0" "$a"; done >> "$GH_LOG"; printf "\\n\\0" >> "$GH_LOG"\n');
        chmodSync(path.join(bin, 'gh'), 0o755);
        const r = run(ALERT, ['open', 'token-expiring', RUN_URL], {PATH: `${bin}:${process.env.PATH}`, GH_LOG: log, ALERT_DATE: '2027-01-15T02:00Z'});
        expect(r.status, r.out).toBe(0);
        const args = readFileSync(log, 'utf8').split('\0');
        const body = args[args.indexOf('--body') + 1];
        expect(body).toBe(`kind: token-expiring\ndate: 2027-01-15T02:00Z\nrun: ${RUN_URL}\nrenew: docs/feature/ops/slip-files-backup.md (section "Renew the slip token")`);
    });
});
