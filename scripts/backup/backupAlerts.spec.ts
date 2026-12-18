import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {spawnSync} from 'child_process';
import {chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';
import {fileURLToPath} from 'url';

// docs/feature/ops/weekly-backup-no-approval.md — backup prod รายสัปดาห์ไม่ต้อง approve:
// role อ่านอย่างเดียว (Rule C) + แจ้งเตือนเมื่อล้ม (Rule D) / ไม่ได้รัน (Rule E) โดยไม่มีข้อมูล DB ในแจ้งเตือน (Rule F)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOAD = path.join(ROOT, 'scripts/backup/load-backup-db-url.sh');
const WATCHDOG = path.join(ROOT, 'scripts/backup/backup-watchdog.sh');
const ALERT = path.join(ROOT, 'scripts/backup/backup-alert.sh');
const RUN_URL = 'https://github.com/yondaimae/codeNormal-dorm/actions/runs/123456';

let work: string;
beforeEach(() => {
    work = mkdtempSync(path.join(tmpdir(), 'dorm-backup-alerts-'));
});
afterEach(() => rmSync(work, {recursive: true, force: true}));

const run = (script: string, args: string[], env: Record<string, string>, input = '') => {
    const result = spawnSync('bash', [script, ...args], {
        encoding: 'utf8',
        input,
        env: {PATH: process.env.PATH!, HOME: process.env.HOME!, ...env} as unknown as NodeJS.ProcessEnv,
    });
    return {status: result.status, out: `${result.stdout}\n${result.stderr}`};
};

describe('load-backup-db-url.sh — Rule C: production backup only connects as backup_reader', () => {
    const load = (env: Record<string, string>) => {
        const githubEnv = path.join(work, 'github_env');
        writeFileSync(githubEnv, '');
        const result = run(LOAD, [], {GITHUB_ENV: githubEnv, ...env});
        return {...result, githubEnv: readFileSync(githubEnv, 'utf8')};
    };

    it('rejects a production URL that connects as postgres (write access)', () => {
        const r = load({TARGET: 'production', BACKUP_DB_URL: 'postgresql://postgres.abcref:s3cret@aws-0.pooler.supabase.com:5432/postgres'});
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/::error::.*backup_reader/);
        expect(r.githubEnv).not.toContain('DB_URL');
    });

    it('rejects a user that only starts with backup_reader', () => {
        const r = load({TARGET: 'production', BACKUP_DB_URL: 'postgresql://backup_reader_admin.abcref:pw@h:5432/postgres'});
        expect(r.status).not.toBe(0);
        expect(r.githubEnv).not.toContain('DB_URL');
    });

    it('accepts backup_reader (direct or pooler form), masks the password and strips quotes', () => {
        for (const user of ['backup_reader', 'backup_reader.abcref']) {
            const url = `postgresql://${user}:p@ss:w0rd@aws-0.pooler.supabase.com:5432/postgres`;
            const r = load({TARGET: 'production', BACKUP_DB_URL: `"${url}"`});
            expect(r.status, r.out).toBe(0);
            expect(r.out).toContain('::add-mask::p@ss:w0rd');
            expect(r.githubEnv).toBe(`DB_URL=${url}\n`);
        }
    });

    it('fails with a clear message when the production secret is missing', () => {
        const r = load({TARGET: 'production', BACKUP_DB_URL: ''});
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/::error::.*BACKUP_DB_URL.*backup-production/);
    });

    it('staging keeps using its DIRECT_URL unchanged', () => {
        const url = 'postgresql://postgres.stgref:pw@h:5432/postgres';
        const r = load({TARGET: 'staging', STAGING_DIRECT_URL: url});
        expect(r.status, r.out).toBe(0);
        expect(r.githubEnv).toBe(`DB_URL=${url}\n`);
    });

    it('rejects an unknown target', () => {
        expect(load({TARGET: 'prod', BACKUP_DB_URL: 'postgresql://backup_reader:pw@h:5432/postgres'}).status).not.toBe(0);
    });
});

describe('backup-watchdog.sh — Rule E: alert when no successful production backup ran on develop (the default branch, where schedules run) in the last 8 days', () => {
    const NOW = '2026-12-07T02:00:00Z';
    const runAt = (createdAt: string, over: Record<string, string> = {}) =>
        ({conclusion: 'success', createdAt, headBranch: 'develop', displayTitle: 'Backup production', url: RUN_URL, ...over});
    const check = (runs: unknown) => run(WATCHDOG, [], {NOW}, typeof runs === 'string' ? runs : JSON.stringify(runs));

    it('alerts when there is no run at all', () => {
        const r = check([]);
        expect(r.status).not.toBe(0);
        expect(r.out).toMatch(/no successful production backup/i);
    });

    it.each([
        ['only failed runs', [runAt('2026-12-06T20:00:00Z', {conclusion: 'failure'})]],
        ['the last success is older than 8 days', [runAt('2026-11-28T20:00:00Z')]],
        ['the success ran on another branch', [runAt('2026-12-06T20:00:00Z', {headBranch: 'main'})]],
        ['the success was a staging backup', [runAt('2026-12-06T20:00:00Z', {displayTitle: 'Backup staging'})]],
    ])('alerts when %s', (_name, runs) => {
        expect(check(runs).status).not.toBe(0);
    });

    it('is quiet when a production backup on develop succeeded within 8 days', () => {
        const r = check([runAt('2026-12-06T20:00:00Z', {conclusion: 'failure'}), runAt('2026-11-30T20:00:00Z')]);
        expect(r.status, r.out).toBe(0);
    });

    it('alerts (fails safe) on input it cannot read', () => {
        expect(check('not json').status).not.toBe(0);
        expect(check('').status).not.toBe(0);
    });
});

describe('backup-alert.sh — Rule D/F: failures open one backup-alert issue with no database details', () => {
    let log: string;
    const fakeGh = (openIssues: string) => {
        const bin = path.join(work, 'bin');
        log = path.join(work, 'gh.log');
        spawnSync('mkdir', ['-p', bin]);
        // บันทึก argv ของทุกการเรียกทีละบรรทัด (แต่ละ arg เป็น base64 — body มีขึ้นบรรทัดใหม่); issue list คืนเลข issue ที่เปิดอยู่
        writeFileSync(path.join(bin, 'gh'), [
            '#!/usr/bin/env bash',
            'line=""; for a in "$@"; do line="$line $(printf "%s" "$a" | base64 | tr -d "\\n")"; done; echo "$line" >> "$GH_LOG"',
            'if [ "$1 $2" = "issue list" ]; then [ -n "$FAKE_OPEN" ] && printf "%s\\n" $FAKE_OPEN; fi',
            'exit 0',
        ].join('\n'));
        chmodSync(path.join(bin, 'gh'), 0o755);
        return {PATH: `${bin}:${process.env.PATH}`, GH_LOG: log, FAKE_OPEN: openIssues, ALERT_DATE: '2026-12-07T02:00Z'};
    };
    const calls = (): string[][] => existsSync(log)
        ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
            .map((l) => l.trim().split(' ').map((a) => Buffer.from(a, 'base64').toString('utf8')))
        : [];
    const argAfter = (call: string[], flag: string) => call[call.indexOf(flag) + 1];

    it('opens a labelled issue whose body is only kind, date and run link', () => {
        const r = run(ALERT, ['open', 'failed', RUN_URL], fakeGh(''));
        expect(r.status, r.out).toBe(0);
        const create = calls().find((c) => c[0] === 'issue' && c[1] === 'create')!;
        expect(create).toBeDefined();
        expect(argAfter(create, '--label')).toBe('backup-alert');
        expect(argAfter(create, '--title')).toMatch(/production backup failed/i);
        expect(argAfter(create, '--body')).toBe(`kind: failed\ndate: 2026-12-07T02:00Z\nrun: ${RUN_URL}`);
    });

    it('comments on the open alert instead of opening a second one', () => {
        run(ALERT, ['open', 'missing', RUN_URL], fakeGh('7'));
        expect(calls().some((c) => c[0] === 'issue' && c[1] === 'create')).toBe(false);
        const comment = calls().find((c) => c[0] === 'issue' && c[1] === 'comment')!;
        expect(comment[2]).toBe('7');
        expect(argAfter(comment, '--body')).toBe(`kind: missing\ndate: 2026-12-07T02:00Z\nrun: ${RUN_URL}`);
    });

    it('close resolves every open alert after a green backup', () => {
        run(ALERT, ['close', RUN_URL], fakeGh('7 9'));
        const closed = calls().filter((c) => c[0] === 'issue' && c[1] === 'close').map((c) => c[2]);
        expect(closed).toEqual(['7', '9']);
    });

    it('close does nothing when no alert is open', () => {
        run(ALERT, ['close', RUN_URL], fakeGh(''));
        expect(calls().some((c) => c[1] === 'close')).toBe(false);
    });

    it.each([
        ['an unknown kind', ['open', 'host=db.example', RUN_URL]],
        ['a link that is not an Actions run', ['open', 'failed', 'https://evil.example/x']],
        ['a run link with extra text', ['open', 'failed', `${RUN_URL} rows=42`]],
        ['an unknown command', ['reopen', RUN_URL]],
    ])('refuses %s and posts nothing', (_name, args) => {
        const r = run(ALERT, args, fakeGh(''));
        expect(r.status).not.toBe(0);
        expect(calls().some((c) => c[0] === 'issue' && (c[1] === 'create' || c[1] === 'comment'))).toBe(false);
    });
});
