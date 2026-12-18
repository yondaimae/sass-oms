import {describe, it, expect} from 'vitest';
import {mkdtempSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import path from 'path';
import {buildChildEnv, DataOpsError, describeTarget, loadEnvFile, parseTargetEnv, resolveTarget} from './targetEnv';

// docs/feature/ops/data-script-runner.md Rule A/B
const REF = 'stagingref1';
const values = (overrides: Record<string, string> = {}) => ({
    DATA_OPS_PROJECT_REF: REF,
    DIRECT_URL: `postgresql://postgres.${REF}:p%40ss@word@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`,
    NEXT_PUBLIC_SUPABASE_URL: `https://${REF}.supabase.co`,
    PROFILE_PII_ENCRYPTION_KEY: 'k-not-printed',
    ...overrides,
});

describe('parseTargetEnv()', () => {
    it('Rule A: refuses a missing or unknown ENV before reading any file', () => {
        for (const value of [undefined, '', 'production', 'Prod', '../x', 'dev ']) {
            expect(() => parseTargetEnv(value), String(value)).toThrow(DataOpsError);
        }
        expect(parseTargetEnv('dev')).toBe('dev');
        expect(parseTargetEnv('staging')).toBe('staging');
        expect(parseTargetEnv('prod')).toBe('prod');
    });
});

describe('loadEnvFile()', () => {
    it('Rule A: refuses when .env.<env> does not exist instead of falling back to .env', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'data-ops-'));
        writeFileSync(path.join(root, '.env'), 'DIRECT_URL=postgresql://dev\n');
        expect(() => loadEnvFile(root, 'staging')).toThrow(/\.env\.staging/);
    });

    it('reads only .env.<env> without touching process.env', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'data-ops-'));
        writeFileSync(path.join(root, '.env.staging'), 'DATA_OPS_PROJECT_REF=abc\nDATA_OPS_TEST_ONLY=1\n');
        expect(loadEnvFile(root, 'staging')).toEqual({DATA_OPS_PROJECT_REF: 'abc', DATA_OPS_TEST_ONLY: '1'});
        expect(process.env.DATA_OPS_TEST_ONLY).toBeUndefined();
    });
});

describe('resolveTarget()', () => {
    it('Rule B: names the missing variables (never their values) when a required key is absent', () => {
        const {DIRECT_URL: _omit, ...rest} = values();
        void _omit;
        expect(() => resolveTarget('staging', {...rest, PROFILE_PII_ENCRYPTION_KEY: ''}, ['PROFILE_PII_ENCRYPTION_KEY'], {}))
            .toThrow(/DIRECT_URL, PROFILE_PII_ENCRYPTION_KEY/);
        try {
            resolveTarget('staging', {...values(), DIRECT_URL: ''}, ['PROFILE_PII_ENCRYPTION_KEY'], {});
        } catch (error) {
            expect((error as Error).message).not.toContain('k-not-printed');
        }
    });

    it('Rule B: refuses when DATA_OPS_PROJECT_REF does not match the project in DIRECT_URL / NEXT_PUBLIC_SUPABASE_URL', () => {
        expect(() => resolveTarget('staging', values({DATA_OPS_PROJECT_REF: 'prodref999'}), [], {})).toThrow(DataOpsError);
        expect(() => resolveTarget('staging', values({NEXT_PUBLIC_SUPABASE_URL: 'https://prodref999.supabase.co'}), [], {})).toThrow(DataOpsError);
    });

    it('Rule B: refuses prod when its project ref equals the dev or staging ref', () => {
        expect(() => resolveTarget('prod', values(), [], {staging: REF})).toThrow(/staging/);
        expect(() => resolveTarget('prod', values(), [], {dev: REF})).toThrow(/dev/);
        expect(resolveTarget('prod', values(), [], {dev: 'devref1', staging: 'otherref'}).projectRef).toBe(REF);
    });

    it('reads the host and project ref of a session pooler URL whose password contains @', () => {
        expect(resolveTarget('staging', values(), [], {})).toEqual({
            env: 'staging', host: 'aws-0-ap-southeast-1.pooler.supabase.com', projectRef: REF,
        });
    });

    it('wraps an unparsable URL without echoing it', () => {
        try {
            resolveTarget('staging', values({DIRECT_URL: 'not a url secret-pass'}), [], {});
            expect.unreachable();
        } catch (error) {
            expect(error).toBeInstanceOf(DataOpsError);
            expect((error as Error).message).not.toContain('secret-pass');
        }
    });
});

describe('describeTarget()', () => {
    it('Rule B: describes the target as env + host + project ref with no password or user in the text', () => {
        const text = describeTarget({env: 'staging', host: 'aws-0-ap-southeast-1.pooler.supabase.com', projectRef: REF}, 'backfill-pii', 'dry-run');
        expect(text).toBe(`target=staging host=aws-0-ap-southeast-1.pooler.supabase.com project=${REF} script=backfill-pii mode=dry-run`);
        expect(text).not.toMatch(/pass|postgres\./);
    });
});

describe('buildChildEnv()', () => {
    const inherited = {
        PATH: '/usr/bin', HOME: '/Users/me', LANG: 'en_US.UTF-8',
        DATABASE_URL: 'postgresql://dev-from-dot-env', PROFILE_PII_ENCRYPTION_KEY: 'dev-key', SUPABASE_SERVICE_ROLE_KEY: 'dev-role',
    };

    it('Rule B: builds the child env only from .env.<env> plus a small allowlist — values inherited from .env are dropped', () => {
        const env = buildChildEnv(inherited, values(), '/repo', 'staging');
        expect(env.PATH).toBe('/usr/bin');
        expect(env.HOME).toBe('/Users/me');
        expect(env.PROFILE_PII_ENCRYPTION_KEY).toBe('k-not-printed');
        expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
        expect(env.DATABASE_URL).not.toBe('postgresql://dev-from-dot-env');
    });

    it('Rule B: points dotenv/config at .env.<env> and uses DIRECT_URL as DATABASE_URL', () => {
        const env = buildChildEnv(inherited, values(), '/repo', 'staging');
        expect(env.DATABASE_URL).toBe(values().DIRECT_URL);
        expect(env.DOTENV_CONFIG_PATH).toBe(path.join('/repo', '.env.staging'));
        expect(env.DOTENV_CONFIG_QUIET).toBe('true');
    });

    it('lets a missing optional key stay missing instead of falling back to the inherited one', () => {
        const env = buildChildEnv({...inherited, PII_ENCRYPTION_KEYS: 'k2:dev'}, values(), '/repo', 'staging');
        expect(env.PII_ENCRYPTION_KEYS).toBeUndefined();
    });
});
