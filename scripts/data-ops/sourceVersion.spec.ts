import {describe, expect, it} from 'vitest';
import {assertSshTarget, parseDeployVersion, sortTagsNewestFirst, suggestTag} from './sourceVersion';
import {DataOpsError} from './targetEnv';

// docs/feature/ops/backup-restore-interactive.md Rule H — เวอร์ชันของแอปที่ DB ต้นทางรันอยู่
const SHA = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';
const versionOutput = (web1: string, web2: string) => [
    'SERVICE VERSION    REVISION                                  IMAGE                                                STATUS',
    `web-1   ${web1} ghcr.io/codenormal/dorm:0.8.0                         running (healthy)`,
    `web-2   ${web2} ghcr.io/codenormal/dorm:0.8.0                         running (healthy)`,
    'cron    0.8.0      ' + SHA + ' ghcr.io/codenormal/dorm:0.8.0                         running',
    'caddy   -          -                                         caddy:2                                              running',
].join('\n');

describe('Rule H — source app version', () => {
    it('reads version and revision from web-1 and web-2 image labels and refuses when they differ (mid-release)', () => {
        expect(parseDeployVersion(versionOutput(`0.8.0      ${SHA}`, `0.8.0      ${SHA}`))).toEqual({version: 'v0.8.0', revision: SHA});
        expect(() => parseDeployVersion(versionOutput(`0.8.0      ${SHA}`, `0.9.0      ${'f'.repeat(40)}`))).toThrow(/web-1.*web-2/);
        expect(() => parseDeployVersion(versionOutput('-          -', '-          -'))).toThrow(DataOpsError);
        expect(() => parseDeployVersion('web-1   not running\nweb-2   not running')).toThrow(DataOpsError);
    });

    it('suggests the newest tag whose migrations match the database when the version cannot be read', () => {
        const migrations: Record<string, string[]> = {
            'v0.9.0': ['a', 'b', 'c'], 'v0.8.1': ['a', 'b'], 'v0.8.0': ['a', 'b'], 'v0.7.0': ['a'],
        };
        const tags = sortTagsNewestFirst(['v0.7.0', 'v0.8.0', 'v0.10.0-rc', 'v0.8.1', 'v0.9.0', 'not-a-version']);
        expect(tags).toEqual(['v0.9.0', 'v0.8.1', 'v0.8.0', 'v0.7.0']);
        expect(suggestTag(tags, (t) => migrations[t] ?? [], ['b', 'a'])).toBe('v0.8.1');
        expect(suggestTag(tags, (t) => migrations[t] ?? [], ['a', 'x'])).toBeNull();
    });

    it('accepts only a plain ssh target so DEPLOY_SSH cannot inject ssh options', () => {
        expect(() => assertSshTarget('deploy@203.0.113.5')).not.toThrow();
        expect(() => assertSshTarget('dorm-vps')).not.toThrow();
        for (const bad of ['', '-oProxyCommand=x', 'deploy@host cmd', 'a;b']) expect(() => assertSshTarget(bad), bad).toThrow(DataOpsError);
    });
});
