import {describe, expect, it} from 'vitest';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';

// backup prod รายสัปดาห์ไม่ต้อง approve — แต่ต้องไม่ถือสิทธิ์เขียน และล้ม/ไม่ได้รันต้องมีคนรู้
// docs/feature/ops/weekly-backup-no-approval.md — พฤติกรรมของ script แต่ละตัวทดสอบใน scripts/backup/backupAlerts.spec.ts
const ROOT = path.resolve(__dirname, '..');
const BACKUP = '.github/workflows/backup-database.yml';
const WATCHDOG = '.github/workflows/backup-watchdog.yml';
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
// ตัดคอมเมนต์ทิ้ง — ตรวจเฉพาะสิ่งที่ GitHub รันจริง
const code = (rel: string) => read(rel).split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).join('\n');
const jobBlock = (yml: string, job: string) => {
    const start = yml.indexOf(`\n  ${job}:\n`);
    if (start < 0) return '';
    const next = yml.slice(start + 1).search(/\n {2}[A-Za-z0-9_-]+:\n/);
    return next < 0 ? yml.slice(start) : yml.slice(start, start + 1 + next);
};

describe('Backup Database workflow — business rules', () => {
    const yml = code(BACKUP);

    it('Rule A: production backup reads BACKUP_DB_URL from backup-production and never PRODUCTION_DOTENV', () => {
        expect(yml).not.toContain('PRODUCTION_DOTENV');
        expect(yml).toMatch(/BACKUP_DB_URL:\s*\$\{\{[^}]*'production'[^}]*secrets\.BACKUP_DB_URL/);
    });

    it('Rule B: scheduled production backup runs in the backup-production environment, not production', () => {
        const envLines = yml.split('\n').filter((l) => /^\s*environment:/.test(l));
        expect(envLines).toHaveLength(2); // job backup (DB) + job slips (ไฟล์สลิป) — ค่าเดียวกัน
        expect(new Set(envLines.map((l) => l.trim())).size).toBe(1);
        expect(envLines[0]).toContain("'backup-production'");
        expect(envLines[0]).toContain("'staging'");
        expect(envLines[0]).not.toMatch(/\|\|\s*'production'\s*\}\}/);
    });

    it('Rule C: production backup fails when the database user is not backup_reader (guard script runs before the dump)', () => {
        const load = yml.indexOf('scripts/backup/load-backup-db-url.sh');
        expect(load).toBeGreaterThan(0);
        expect(yml.indexOf('actions/checkout')).toBeLessThan(load);
        expect(yml.indexOf('scripts/backup/backup-db.sh')).toBeGreaterThan(load);
    });

    it('Rule D: a failed or cancelled production backup (DB or slips) opens or updates a backup-alert issue', () => {
        // การตัดสินใจ (failed/cancelled/token-expiring/close) ทดสอบใน scripts/backup/slipsBackup.spec.ts (Rule G)
        const notify = jobBlock(yml, 'notify');
        expect(notify).toMatch(/needs:\s*\[backup, slips\]/);
        expect(notify).toMatch(/if:\s*\$\{\{\s*always\(\)\s*&&\s*\(inputs\.target \|\| 'production'\) == 'production'\s*\}\}/);
        expect(notify).toMatch(/BACKUP_RESULT:\s*\$\{\{\s*needs\.backup\.result\s*\}\}/);
        expect(notify).toMatch(/SLIPS_RESULT:\s*\$\{\{\s*needs\.slips\.result\s*\}\}/);
        expect(notify).toMatch(/TOKEN_DAYS_LEFT:\s*\$\{\{\s*needs\.slips\.outputs\.token_days_left\s*\}\}/);
        expect(notify).toContain('scripts/backup/backup-notify.sh');
    });

    it('Rule H: slip files are backed up with the read-only slip token only — never a DB URL, app env or S3 access key', () => {
        const slips = jobBlock(yml, 'slips');
        expect(slips).not.toBe('');
        const secrets = [...slips.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]).sort();
        expect([...new Set(secrets)]).toEqual(['SLIPS_ANON_KEY', 'SLIPS_READ_TOKEN']);
        expect(slips).not.toMatch(/SLIPS_S3_ENDPOINT|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY/); // endpoint มาจาก ref ใน token เท่านั้น
    });

    it('Rule F: the slip token is checked before copying and its days-left reaches notify', () => {
        const slips = jobBlock(yml, 'slips');
        const check = slips.indexOf('scripts/backup/slips-token.sh days-left');
        expect(check).toBeGreaterThan(0);
        expect(slips.indexOf('scripts/backup/backup-slips.sh')).toBeGreaterThan(check);
        expect(slips).toMatch(/outputs:\s*\n\s*token_days_left:\s*\$\{\{\s*steps\.token\.outputs\.days_left\s*\}\}/);
    });

    it('Rule I: only the age-encrypted slip archive is uploaded', () => {
        const slips = jobBlock(yml, 'slips');
        expect(slips).toMatch(/age -r "\$RECIPIENT" -o "\$RUNNER_TEMP\/\$NAME\.tar\.age"/);
        expect(slips).toMatch(/rm -rf "\$RUNNER_TEMP\/slips"/);
        expect(slips).toMatch(/path: \$\{\{ runner\.temp \}\}\/\$\{\{ steps\.pack\.outputs\.name \}\}\.tar\.age/);
    });
});

describe('Backup Watchdog workflow — business rules', () => {
    it('Rule E: the watchdog alerts when no successful production backup ran on develop in the last 8 days', () => {
        expect(existsSync(path.join(ROOT, WATCHDOG))).toBe(true);
        const yml = code(WATCHDOG);
        expect(yml).toMatch(/schedule:\s*\n\s*- cron: "[^"]+"/);
        expect(yml).toContain('workflow_dispatch');
        expect(yml).toMatch(/gh run list --workflow backup-database\.yml --branch develop/);
        expect(yml).toContain('scripts/backup/backup-watchdog.sh');
        expect(yml).toMatch(/backup-alert\.sh open missing/);
    });

    it('Rule E: run names let the watchdog tell production runs from staging runs', () => {
        expect(code(BACKUP)).toMatch(/^run-name: Backup \$\{\{ inputs\.target \|\| 'production' \}\}$/m);
    });
});

describe('backup workflows — wiring', () => {
    it('watchdog has only contents: read, actions: read and issues: write', () => {
        const yml = code(WATCHDOG);
        const perms = yml.match(/^permissions:\n((?: {2}\S.*\n)+)/m)?.[1].trim().split('\n').map((l) => l.trim()).sort();
        expect(perms).toEqual(['actions: read', 'contents: read', 'issues: write']);
        expect(yml).not.toMatch(/secrets\./);
        expect(yml).not.toMatch(/environment:/);
    });

    it('only the notify job can write issues — the job holding the DB URL cannot', () => {
        const yml = code(BACKUP);
        expect(yml).toMatch(/^permissions:\n {2}contents: read\n(?! )/m);
        expect(jobBlock(yml, 'backup')).not.toContain('issues: write');
        expect(jobBlock(yml, 'slips')).not.toContain('issues: write');
        expect(jobBlock(yml, 'notify')).toContain('issues: write');
        expect(jobBlock(yml, 'notify')).not.toMatch(/secrets\./);
    });

    it('staging target still uses the staging environment and DIRECT_URL', () => {
        expect(code(BACKUP)).toMatch(/STAGING_DIRECT_URL:\s*\$\{\{\s*inputs\.target == 'staging' && secrets\.DIRECT_URL \|\| ''\s*\}\}/);
    });

    it('notify passes the run link and the token to gh only through GH_TOKEN', () => {
        const notify = jobBlock(code(BACKUP), 'notify');
        expect(notify).toMatch(/GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
        expect(notify).toMatch(/RUN_URL:\s*\$\{\{ github\.server_url \}\}\/\$\{\{ github\.repository \}\}\/actions\/runs\/\$\{\{ github\.run_id \}\}/);
    });
});
