import {describe, expect, it} from 'vitest';
import {spawnSync} from 'child_process';
import {readFileSync} from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

// docs/feature/ops/backup-restore-interactive.md — ตัวแปรที่พิมพ์ผิดต้อง error ไม่ใช่ถูกเมินเงียบๆ (make -n: ไม่รันอะไรจริง)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dryMake = (...args: string[]) => spawnSync('make', ['-n', ...args], {cwd: ROOT, encoding: 'utf8'});

describe('backup/restore make targets reject unknown variables', () => {
    it.each([
        ['backup', 'FIEL=x'],
        ['restore-test', 'MIGRATIONS_REF=v0.8.0'],
        ['restore-test', 'AGE_IDENTITY_FILE=/k'],
        ['remove-restore-test', 'KEEP=1'],
    ])('make %s %s fails naming the variable', (target, variable) => {
        const result = dryMake(target, variable);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain(variable.split('=')[0]);
    });

    it('accepts the documented flags', () => {
        expect(dryMake('backup', 'ENV=prod', 'YES=1', 'VERSION=v0.8.0').status).toBe(0);
        expect(dryMake('restore-test', 'FILE=x', 'KEY_FILE=/k', 'PII=0', 'KEEP=0', 'YES=1', 'VERSION=v0.8.0').status).toBe(0);
        expect(dryMake('remove-restore-test').status).toBe(0);
    });

    it('a real (not -n) run with valid flags gets past the variable check — Makefile `export` expands every variable for the recipe', () => {
        const result = spawnSync('make', ['restore-test', 'FILE=/nonexistent/backup.tar.age', 'KEY_FILE=/k', 'PII=0', 'KEEP=0', 'YES=1'],
            {cwd: ROOT, encoding: 'utf8', input: ''});
        expect(result.stderr).not.toContain('unknown variable');
        expect(result.stderr).toMatch(/backup file not found|not found/);
    });

    it('the old command names are gone', () => {
        expect(dryMake('db-backup', 'ENV=prod').status).not.toBe(0);
        expect(dryMake('db-restore-test').status).not.toBe(0);
    });
});

describe('make restore-test strips every test seam', () => {
    it('unsets each RESTORE_TEST_* seam the script reads (a seam that reaches real runs could swap the PII key or copy decrypted files)', () => {
        const script = readFileSync(path.join(ROOT, 'scripts/backup/restore-test.sh'), 'utf8');
        const seams = [...new Set([...script.matchAll(/RESTORE_TEST_[A-Z_]+/g)].map((m) => m[0]))].filter((s) => s !== 'RESTORE_TEST_PGPASSWORD');
        expect(seams).toEqual(expect.arrayContaining(['RESTORE_TEST_PII_ENV_DIR', 'RESTORE_TEST_WORK_COPY']));
        const makefile = readFileSync(path.join(ROOT, 'Makefile'), 'utf8').replace(/\\\n/g, ' ');
        const strip = /^NO_TEST_SEAMS = (.*)$/m.exec(makefile)?.[1] ?? '';
        for (const seam of seams) expect(strip, seam).toContain(`-u ${seam}`);
    });

    it('accepts SHOW_PII', () => {
        expect(dryMake('restore-test', 'FILE=x', 'KEY_FILE=/k', 'PII=1', 'KEEP=0', 'YES=1', 'SHOW_PII=1').status).toBe(0);
    });
});
