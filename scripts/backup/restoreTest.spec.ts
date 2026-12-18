import {describe, expect, it} from 'vitest';
import {
    assertThrowawayTarget,
    checkAuthCounts,
    checkKeyTables,
    checkMigrations,
    assertGitRefName,
    parseMigrationTree,
    checkPii,
    checkTableTotal,
    compareTableCounts,
    hostsFromEnvValues,
    parseCounts,
    parseChecksums,
    compareChecksums,
    parseManifest,
    parseMigrations,
    RestoreTarget,
    RestoreTestError,
    serverMajor,
    tallyPii,
    urlHostPort,
    worst,
    parseFlags,
    missingAnswers,
    maskName,
    maskPhone,
    piiShowMode,
    piiSampleLines,
    listBackups,
    backupOrigin,
    describeOrigin,
    migrationRevision,
    checkManifestCopy,
    selectRemovable,
    thaiSummary,
} from './restoreTest';

// docs/feature/ops/db-restore-test.md
const target = (overrides: Partial<RestoreTarget> = {}): RestoreTarget => ({
    host: '127.0.0.1',
    port: 49731,
    container: 'dorm-restore-test-0a1b2c3d',
    dockerEndpoint: 'unix:///Users/me/.docker/run/docker.sock',
    ...overrides,
});

const PROD_ENV = {
    DIRECT_URL: 'postgresql://postgres.prodref:p@ss@word@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
    DATABASE_URL: '"postgresql://postgres.prodref:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"',
    NEXT_PUBLIC_SUPABASE_URL: 'https://prodref.supabase.co',
};

describe('Rule A — restore target must be a throwaway local container', () => {
    it('accepts a random high port on loopback in a dorm-restore-test-* container on local Docker', () => {
        expect(() => assertThrowawayTarget(target(), hostsFromEnvValues('.env.prod', PROD_ENV))).not.toThrow();
        expect(() => assertThrowawayTarget(target({host: 'localhost', dockerEndpoint: ''}), [])).not.toThrow();
    });

    it('refuses any dev/staging/prod database host', () => {
        const known = hostsFromEnvValues('.env.prod', PROD_ENV);
        for (const host of ['aws-0-ap-southeast-1.pooler.supabase.com', 'db.prodref.supabase.co', 'prodref.supabase.co', '10.0.0.5', 'dorm.codenormal.com']) {
            expect(() => assertThrowawayTarget(target({host}), known), host).toThrow(RestoreTestError);
        }
    });

    it('refuses loopback when it is the host:port an env file points at (local Supabase / port-forwarded DB)', () => {
        const known = hostsFromEnvValues('.env', {DIRECT_URL: 'postgresql://postgres:postgres@127.0.0.1:44001/postgres'});
        expect(() => assertThrowawayTarget(target({port: 44001}), known)).toThrow(/\.env DIRECT_URL/);
        expect(() => assertThrowawayTarget(target({host: 'localhost', port: 44001}), known)).toThrow(RestoreTestError);
    });

    it('refuses standard Postgres/Supabase ports even on loopback', () => {
        for (const port of [5432, 6543, 54322, 80, 0, 70000, Number.NaN]) {
            expect(() => assertThrowawayTarget(target({port}), []), String(port)).toThrow(RestoreTestError);
        }
    });

    it('refuses a container name that is not a generated throwaway name', () => {
        for (const container of ['dorm-db', 'supabase_db_dorm', 'dorm-restore-test-', 'dorm-restore-test-XYZ12345', 'x-dorm-restore-test-0a1b2c3d']) {
            expect(() => assertThrowawayTarget(target({container}), []), container).toThrow(RestoreTestError);
        }
    });

    it('refuses a remote Docker endpoint (the container would run on that machine, e.g. the prod VPS)', () => {
        for (const dockerEndpoint of ['tcp://10.0.0.5:2376', 'ssh://deploy@dorm.codenormal.com', 'https://docker.example.com']) {
            expect(() => assertThrowawayTarget(target({dockerEndpoint}), []), dockerEndpoint).toThrow(/not this machine/);
        }
    });

    it('error messages never contain the password from an env URL', () => {
        const known = hostsFromEnvValues('.env', {DIRECT_URL: 'postgresql://u:topsecret@127.0.0.1:44001/postgres'});
        expect(() => assertThrowawayTarget(target({port: 44001}), known)).toThrow(expect.objectContaining({message: expect.not.stringContaining('topsecret')}));
    });
});

describe('urlHostPort()', () => {
    it('reads host/port when the password contains @ and the value is quoted', () => {
        expect(urlHostPort(PROD_ENV.DIRECT_URL)).toEqual({host: 'aws-0-ap-southeast-1.pooler.supabase.com', port: 5432});
        expect(urlHostPort(PROD_ENV.DATABASE_URL)).toEqual({host: 'aws-0-ap-southeast-1.pooler.supabase.com', port: 6543});
        expect(urlHostPort('https://prodref.supabase.co')).toEqual({host: 'prodref.supabase.co', port: 443});
        expect(urlHostPort('postgresql://u:p@[::1]:44001/db')).toEqual({host: '::1', port: 44001});
        expect(urlHostPort('not a url')).toBeNull();
    });
});

describe('Rule B — row counts against the counts taken at backup time', () => {
    const source = parseCounts('billing.Invoice 12\nrooms.Room 50\nusers.Profile 3\n');
    const backupRestored = parseCounts('billing.Invoice 12\nrooms.Room 50\nusers.Profile 3\n');

    it('passes when every table restores the same rows as the backup-time restore', () => {
        const {checks} = compareTableCounts(source, backupRestored, parseCounts('billing.Invoice 12\nrooms.Room 50\nusers.Profile 3'));
        expect(worst(checks)).toBe('pass');
    });

    it('fails when a table is missing after restore', () => {
        const {checks, rows} = compareTableCounts(source, backupRestored, parseCounts('billing.Invoice 12\nrooms.Room 50'));
        expect(worst(checks)).toBe('fail');
        expect(rows.find((r) => r.table === 'users.Profile')?.status).toBe('fail');
    });

    it('fails when a table had rows at backup time but restores empty', () => {
        const {checks} = compareTableCounts(source, new Map(), parseCounts('billing.Invoice 0\nrooms.Room 50\nusers.Profile 3'));
        expect(checks.find((c) => c.status === 'fail')?.message).toMatch(/billing\.Invoice/);
    });

    it('fails when the same dump restores a different row count than at backup time', () => {
        const {checks} = compareTableCounts(source, backupRestored, parseCounts('billing.Invoice 11\nrooms.Room 50\nusers.Profile 3'));
        expect(worst(checks)).toBe('fail');
    });

    it('only warns when source differs but the dump restores identically (written during backup)', () => {
        const live = parseCounts('billing.Invoice 13\nrooms.Room 50\nusers.Profile 3');
        const {checks} = compareTableCounts(live, backupRestored, backupRestored);
        expect(worst(checks)).toBe('warn');
    });

    it('fails when the table count differs from manifest.txt', () => {
        expect(checkTableTotal({tables: '40'}, source).status).toBe('fail');
        expect(checkTableTotal({tables: '3'}, source).status).toBe('pass');
    });

    it('compares login accounts when the backup has source-auth-counts.txt, warns when it predates it', () => {
        const restored = parseCounts('auth.identities 4\nauth.users 4');
        expect(worst(checkAuthCounts(parseCounts('auth.identities 4\nauth.users 4'), restored))).toBe('pass');
        expect(worst(checkAuthCounts(parseCounts('auth.identities 4\nauth.users 4'), parseCounts('auth.identities 4\nauth.users 0')))).toBe('fail');
        expect(worst(checkAuthCounts(null, restored))).toBe('warn');
    });

    it('rejects a malformed counts file instead of reading it as zero', () => {
        expect(() => parseCounts('users.Profile three')).toThrow(RestoreTestError);
    });
});

describe('Rule F — table content matches the checksums taken at backup time', () => {
    const md5 = (c: string) => c.repeat(32);
    const source = parseChecksums(`users.Profile ${md5('a')}\ntenant.Plan ${md5('b')}\nbilling.Invoice ${md5('c')}`);

    it('passes when every table restores to the same content checksum', () => {
        const checks = compareChecksums(source, new Map(source));
        expect(worst(checks)).toBe('pass');
        expect(checks[0].message).toContain('3 tables');
    });

    it('fails naming each table whose content differs, even when its row count is the same', () => {
        const restored = new Map(source).set('users.Profile', md5('f')).set('billing.Invoice', md5('e'));
        const checks = compareChecksums(source, restored);
        expect(worst(checks)).toBe('fail');
        const fail = checks.find((c) => c.status === 'fail')!;
        expect(fail.message).toContain('users.Profile');
        expect(fail.message).toContain('billing.Invoice');
        expect(fail.message).not.toContain('tenant.Plan');
    });

    it('fails when a checksummed table is missing after restore, or the restore has a table the backup did not checksum', () => {
        const missing = new Map(source);
        missing.delete('tenant.Plan');
        expect(compareChecksums(source, missing).find((c) => c.status === 'fail')!.message).toContain('tenant.Plan');
        const extra = new Map(source).set('rooms.Room', md5('d'));
        expect(compareChecksums(source, extra).find((c) => c.status === 'fail')!.message).toContain('rooms.Room');
    });

    it('warns, not fails, for an old backup that has no checksums', () => {
        const checks = compareChecksums(null, new Map(source));
        expect(worst(checks)).toBe('warn');
        expect(checks[0].message).toContain('predates');
    });

    it('rejects a malformed checksums file instead of treating it as matching', () => {
        expect(() => parseChecksums('users.Profile not-a-md5')).toThrow(RestoreTestError);
        expect(() => parseChecksums('users.Profile')).toThrow(RestoreTestError);
    });
});

describe('Rule C — key tables are non-empty', () => {
    it('fails naming each empty or missing key table', () => {
        const check = checkKeyTables(parseCounts('users.Profile 0\ntenant.Plan 4'), ['users.Profile', 'tenant.Plan', 'auth.users']);
        expect(check.status).toBe('fail');
        expect(check.message).toContain('users.Profile');
        expect(check.message).toContain('auth.users');
        expect(check.message).not.toContain('tenant.Plan');
    });
});

describe('Rule D — migration version matches the repo', () => {
    const repo = ['20261031090000_a', '20261121090000_b'];
    const applied = (lines: string) => parseMigrations(lines);

    it('passes when every repo migration is applied and finished', () => {
        expect(worst(checkMigrations(applied('20261031090000_a t f\n20261121090000_b t f'), repo))).toBe('pass');
    });

    it('fails when the backup is behind the repo latest', () => {
        const checks = checkMigrations(applied('20261031090000_a t f'), repo);
        expect(worst(checks)).toBe('fail');
        expect(checks[0].message).toContain('20261121090000_b');
    });

    it('fails when the backup has a migration this checkout does not know', () => {
        expect(worst(checkMigrations(applied('20261031090000_a t f\n20261121090000_b t f\n20261201000000_c t f'), repo))).toBe('fail');
    });

    it('fails on an unfinished (failed) migration; a rolled-back one does not count as applied', () => {
        expect(worst(checkMigrations(applied('20261031090000_a t f\n20261121090000_b f f'), repo))).toBe('fail');
        expect(worst(checkMigrations(applied('20261031090000_a t f\n20261121090000_b f t\n20261121090000_b t f'), repo))).toBe('pass');
    });

    it('fails when _prisma_migrations did not restore', () => {
        expect(worst(checkMigrations(null, repo))).toBe('fail');
    });

    it('compares against the deployed version and names it, so an undeployed checkout migration does not fail', () => {
        const tagMigrations = parseMigrationTree('20261031090000_a\nmigration_lock.toml\n');
        const checks = checkMigrations(applied('20261031090000_a t f'), tagMigrations, 'v0.8.0');
        expect(worst(checks)).toBe('pass');
        expect(checks[0].message).toContain('v0.8.0');
        const behind = checkMigrations(applied('20261031090000_a t f'), repo, 'v0.9.0');
        expect(behind[0].message).toContain('v0.9.0');
    });

    it('refuses a VERSION that is not a plain git ref name', () => {
        expect(() => assertGitRefName('v0.8.0')).not.toThrow();
        expect(() => assertGitRefName('release/v0.8.0')).not.toThrow();
        for (const bad of ['', '--output=x', 'v0.8.0;rm', 'a..b', 'v 0.8']) {
            expect(() => assertGitRefName(bad)).toThrow(RestoreTestError);
        }
    });
});

describe('Rule E — PII decrypt sample reports counts only', () => {
    const isEncrypted = (v: string) => v.startsWith('v2.');
    const decrypt = (v: string) => {
        if (v.endsWith('bad')) throw new Error('auth tag mismatch');
        return 'secret plaintext';
    };

    it('counts ok/failed/plaintext/empty and never returns the decrypted values', () => {
        const tally = tallyPii(['v2.ok', 'v2.bad', 'plain', null, '', 'v2.ok2'], isEncrypted, decrypt);
        expect(tally).toEqual({ok: 2, failed: 1, plaintext: 1, empty: 2});
        expect(JSON.stringify(tally)).not.toContain('secret plaintext');
    });

    it('fails on any decrypt failure, warns when nothing encrypted was sampled or plaintext remains', () => {
        expect(checkPii({ok: 5, failed: 1, plaintext: 0, empty: 0}).status).toBe('fail');
        expect(checkPii({ok: 0, failed: 0, plaintext: 0, empty: 3}).status).toBe('warn');
        expect(checkPii({ok: 5, failed: 0, plaintext: 2, empty: 0}).status).toBe('warn');
        expect(checkPii({ok: 5, failed: 0, plaintext: 0, empty: 1}).status).toBe('pass');
    });
});

describe('manifest', () => {
    it('reads the Postgres major version used to pick the restore image', () => {
        expect(serverMajor(parseManifest('created_at=x\nserver_version=17.11\ntables=40'))).toBe(17);
        expect(serverMajor(parseManifest('server_version=17.11 (Debian 17.11-1.pgdg13+2)'))).toBe(17);
        expect(() => serverMajor(parseManifest('tables=40'))).toThrow(RestoreTestError);
    });
});

// docs/feature/ops/backup-restore-interactive.md
const MANIFEST_V = [
    'created_at=2026-11-29T12:00:00Z', 'server_version=17.11', 'schemas=public users', 'tables=40', 'rows=888',
    'source_env=prod', 'app_version=v0.8.0', 'app_revision=1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d', 'app_version_source=image-labels',
    'latest_migration=20261031090000_meter_reading_unit_price_4dp', 'migrations_applied=43',
].join('\n');
const MANIFEST_OLD = 'created_at=2026-11-26T09:11:12Z\nserver_version=17.11\nschemas=public users\ntables=40\nrows=888';

describe("Rule D' — migrations are compared with the backup's own version, never the checkout", () => {
    it('compares applied migrations with the deployed revision recorded in the manifest, not the checkout', () => {
        expect(migrationRevision(parseManifest(MANIFEST_V))).toEqual({ref: '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d', label: 'v0.8.0'});
        // a VERSION answer does not override what the backup itself recorded
        expect(migrationRevision(parseManifest(MANIFEST_V), 'v0.9.0').label).toBe('v0.8.0');
    });

    it('asks for a tag when an old backup has no recorded revision, and never falls back to the checkout', () => {
        expect(() => migrationRevision(parseManifest(MANIFEST_OLD))).toThrow(/VERSION=/);
        expect(migrationRevision(parseManifest(MANIFEST_OLD), 'v0.8.0')).toEqual({ref: 'v0.8.0', label: 'v0.8.0'});
        expect(() => migrationRevision(parseManifest(MANIFEST_OLD), '--output=x')).toThrow(RestoreTestError);
    });

    it('fails when the manifest inside the archive disagrees with the copy outside it', () => {
        expect(checkManifestCopy(MANIFEST_V, MANIFEST_V).status).toBe('pass');
        expect(checkManifestCopy(MANIFEST_V.replace('v0.8.0', 'v0.9.0'), MANIFEST_V).status).toBe('fail');
        expect(checkManifestCopy(null, MANIFEST_V).status).toBe('pass'); // workflow artifact: only the copy inside
    });

    it('describes where the backup came from for the confirmation question', () => {
        expect(describeOrigin(backupOrigin(parseManifest(MANIFEST_V))))
            .toBe('prod v0.8.0 @ 1a2b3c4 (20261031090000_meter_reading_unit_price_4dp)');
        expect(describeOrigin(backupOrigin(parseManifest(MANIFEST_OLD)))).toBe('unknown environment, version not recorded');
    });
});

describe('Rule G — every question has a flag; nothing is asked when all flags are given', () => {
    const all = {FILE: 'backups/prod-x', KEY_FILE: '/k', PII: '0', KEEP: '0', YES: '1'};

    it('asks nothing when every answer is given by a flag', () => {
        expect(missingAnswers(parseFlags(all), {needsVersion: false})).toEqual([]);
        expect(missingAnswers(parseFlags({...all, VERSION: 'v0.8.0'}), {needsVersion: true})).toEqual([]);
    });

    it('errors naming the missing flag instead of waiting when stdin is not a terminal', () => {
        expect(missingAnswers(parseFlags({}), {needsVersion: true})).toEqual(['FILE', 'YES', 'VERSION', 'KEY_FILE', 'PII', 'KEEP']);
        expect(missingAnswers(parseFlags({...all, PII: ''}), {needsVersion: false})).toEqual(['PII']);
    });

    it('rejects an invalid value instead of guessing (PII=maybe, KEEP=yes, YES=0)', () => {
        for (const bad of [{PII: 'maybe'}, {KEEP: 'yes'}, {YES: '0'}, {VERSION: 'v 1'}]) {
            expect(() => parseFlags(bad), JSON.stringify(bad)).toThrow(RestoreTestError);
        }
        expect(parseFlags({PII: '1', KEEP: '0'})).toMatchObject({pii: true, keep: false});
    });

    it('lists the 5 newest backups, newest first, and Enter picks the newest', () => {
        const entries = ['prod-20261101-000000Z', 'prod-20261126-091058Z', 'prod-20261129-120000Z', 'prod-20261010-000000Z',
            'prod-20261102-000000Z', 'prod-20261103-000000Z', 'prod-20261104-000000Z']
            .map((dir) => ({dir, manifest: dir === 'prod-20261129-120000Z' ? MANIFEST_V : MANIFEST_OLD}));
        const list = listBackups(entries);
        expect(list.map((b) => b.dir)).toEqual(['prod-20261129-120000Z', 'prod-20261126-091058Z', 'prod-20261104-000000Z',
            'prod-20261103-000000Z', 'prod-20261102-000000Z']);
        expect(list[0]).toMatchObject({label: 'prod v0.8.0', tables: '40', rows: '888'});
    });
});

describe('Rule I — remove-restore-test removes only what nobody is using', () => {
    it('removes kept and pre-label containers, and orphaned ones whose owner process is gone, but not a run in progress', () => {
        const alive = (pid: string) => pid === '111';
        const names = selectRemovable([
            {name: 'dorm-restore-test-00000001', keep: '1', pid: '111'},
            {name: 'dorm-restore-test-00000002', keep: '', pid: ''},
            {name: 'dorm-restore-test-00000003', keep: '0', pid: '222'},
            {name: 'dorm-restore-test-00000004', keep: '0', pid: '111'},
        ], alive);
        expect(names).toEqual(['dorm-restore-test-00000001', 'dorm-restore-test-00000002', 'dorm-restore-test-00000003']);
    });

    it('never selects a container that is not a generated restore-test name', () => {
        expect(selectRemovable([{name: 'dorm-web-1', keep: '1', pid: ''}], () => false)).toEqual([]);
    });
});

describe('Thai summary', () => {
    it('names every check group with its result and the elapsed time', () => {
        const text = thaiSummary([{name: 'จำนวนแถว', status: 'pass'}, {name: 'checksum เนื้อหา', status: 'fail'}, {name: 'PII', status: 'warn'}], 42);
        expect(text).toContain('ผ่าน 1');
        expect(text).toContain('ไม่ผ่าน 1');
        expect(text).toContain('เตือน 1');
        expect(text).toContain('42 วินาที');
        expect(text).toMatch(/✗ checksum เนื้อหา/);
    });
});

describe('SHOW_PII — decrypted samples for the owner to eyeball', () => {
    const enc = (v: string) => `ENC(${v})`;
    const isEnc = (v: string) => v.startsWith('ENC(');
    const dec = (v: string) => {
        if (v === 'ENC(broken)') throw new Error('bad tag');
        return v.slice(4, -1);
    };
    const rows = [
        {workspace: 'หอสุขใจ', room: 'A101', firstName: enc('สมชาย'), lastName: enc('ใจดี'), phone: enc('081-234-5678')},
        {workspace: 'Dorm B', room: null, firstName: 'plain', lastName: null, phone: '0899999999'},
        {workspace: 'Dorm C', room: 'C3', firstName: enc('broken'), lastName: enc('Li'), phone: null},
    ];

    it('prod masks names to first and last character, e.g. ส***ย (Thai vowels stay with their consonant)', () => {
        expect(maskName('สมชาย')).toBe('ส***ย');
        expect(maskName('ใจดี')).toBe('ใ*ดี');
        expect(maskName('John')).toBe('J**n');
        expect(maskName('Li')).toBe('L*');
        expect(maskName('A')).toBe('*');
        expect(maskName('')).toBe('');
    });

    it('prod shows only the last 3 digits of a phone number', () => {
        expect(maskPhone('081-234-5678')).toBe('*******678');
        expect(maskPhone('+66 81 234 5678')).toBe('********678');
        expect(maskPhone('123')).toBe('***');
    });

    it('prod backups print masked values; the full value never appears', () => {
        const out = piiSampleLines(rows, piiShowMode('prod'), isEnc, dec).join('\n');
        expect(out).toContain('workspace หอสุขใจ  room A101  name ส***ย ใ*ดี  phone *******678');
        for (const secret of ['สมชาย', 'ใจดี', '5678', '234']) expect(out).not.toContain(secret);
    });

    it('staging and dev backups print the full decrypted value', () => {
        for (const env of ['staging', 'dev']) {
            expect(piiSampleLines(rows, piiShowMode(env), isEnc, dec)[0]).toBe('  1) workspace หอสุขใจ  room A101  name สมชาย ใจดี  phone 081-234-5678');
        }
    });

    it('never prints a plaintext (unencrypted) name or phone, and marks values that do not decrypt', () => {
        const [, plain, broken] = piiSampleLines(rows, 'full', isEnc, dec);
        expect(plain).toBe('  2) workspace Dorm B  room -  name (not encrypted)');
        expect(broken).toBe('  3) workspace Dorm C  room C3  name (cannot decrypt) Li');
    });

    it('refuses when the backup environment is unknown', () => {
        for (const env of [null, undefined, '', 'production', 'unknown']) {
            expect(() => piiShowMode(env), String(env)).toThrow(/SHOW_PII=1 needs the backup's environment/);
        }
    });

    it('refuses SHOW_PII=1 with PII=0, and is optional otherwise (not a missing answer)', () => {
        expect(() => parseFlags({PII: '0', SHOW_PII: '1'})).toThrow(/SHOW_PII=1 needs PII=1/);
        expect(() => parseFlags({SHOW_PII: 'yes'})).toThrow(RestoreTestError);
        expect(parseFlags({PII: '1', SHOW_PII: '1'})).toMatchObject({pii: true, showPii: true});
        expect(missingAnswers(parseFlags({FILE: 'f', KEY_FILE: 'k', PII: '1', KEEP: '0', YES: '1'}), {needsVersion: false})).toEqual([]);
    });
});
