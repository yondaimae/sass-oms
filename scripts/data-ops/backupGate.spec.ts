import {describe, it, expect} from 'vitest';
import {backupDirName, backupMarker, BACKUP_MAX_AGE_MINUTES, findFreshBackup} from './backupGate';

// docs/feature/ops/data-script-runner.md Rule D
const NOW = new Date('2026-11-07T10:00:00.000Z');
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);
const prod = {env: 'prod' as const, projectRef: 'prodref1'};
const candidate = (dir: string, marker: unknown) => ({dir, marker});

describe('backup gate', () => {
    it('names a backup folder by env and UTC time', () => {
        expect(backupDirName('prod', NOW)).toBe('prod-20261107-100000Z');
    });

    it('Rule D: accepts a successful prod backup of the same project made within 60 minutes', () => {
        const result = findFreshBackup([
            candidate('prod-old', backupMarker(prod, minutesAgo(200), true)),
            candidate('prod-new', backupMarker(prod, minutesAgo(BACKUP_MAX_AGE_MINUTES - 1), true)),
        ], prod, NOW);
        expect(result).toEqual({ok: true, dir: 'prod-new', ageMinutes: 59});
    });

    it('Rule D: rejects a backup older than 60 minutes, of another env/project, or without the success marker', () => {
        const reject = (marker: unknown) => findFreshBackup([candidate('x', marker)], prod, NOW);
        expect(reject(backupMarker(prod, minutesAgo(61), true)).ok).toBe(false);
        expect(reject(backupMarker({env: 'staging', projectRef: 'prodref1'}, minutesAgo(5), true)).ok).toBe(false);
        expect(reject(backupMarker({env: 'prod', projectRef: 'other'}, minutesAgo(5), true)).ok).toBe(false);
        expect(reject(null).ok).toBe(false);
        expect(reject({env: 'prod', projectRef: 'prodref1'}).ok).toBe(false);
        expect(findFreshBackup([], prod, NOW)).toEqual({ok: false, reason: expect.stringContaining('make backup ENV=prod')});
    });

    it('Rule D: rejects a prod backup that was not encrypted', () => {
        expect(findFreshBackup([candidate('x', backupMarker(prod, minutesAgo(5), false))], prod, NOW).ok).toBe(false);
    });

    it('rejects a marker dated in the future (clock skew or a hand-edited file)', () => {
        expect(findFreshBackup([candidate('x', backupMarker(prod, new Date(NOW.getTime() + 10 * 60_000), true))], prod, NOW).ok).toBe(false);
    });
});
