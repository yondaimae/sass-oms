import {describe, it, expect} from 'vitest';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import {OVERRIDE_FILE, PRODUCTION_DEPLOY_PATHS, findOverrideViolations, findReplicaHeaderInProduction} from './prodlikeParity';

// prod-like local profile = compose ของ prod (docker-compose.yml + deploy/Caddyfile + Dockerfile) + override ไฟล์เดียวที่แก้ได้แค่
// env ที่ปลอดภัย — กัน profile drift ออกจาก prod, กันอีเมลจริง และกัน header บอก replica หลุดไป prod
// ดู docs/feature/ops/prodlike-e2e-release-gate.md
const ROOT = path.resolve(__dirname, '..');

const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const listFiles = (rel: string): string[] => {
    const abs = path.join(ROOT, rel);
    if (!existsSync(abs)) return [];
    if (statSync(abs).isFile()) return [rel];
    return readdirSync(abs).flatMap((name) => listFiles(path.join(rel, name)));
};

describe('prod-like override (docker-compose.prodlike.yml)', () => {
    it('Rule R6: the real override only adds safe env vars to web-1/web-2 and a local mail catcher', () => {
        expect(existsSync(path.join(ROOT, OVERRIDE_FILE)), `${OVERRIDE_FILE} is missing`).toBe(true);
        expect(findOverrideViolations(read(OVERRIDE_FILE))).toEqual([]);
    });

    it('Rule R6: flags an override that changes the image, replicas, Caddy or adds unknown env', () => {
        const drifted = [
            'services:',
            '  web-1:',
            '    image: something-else',
            '    environment:',
            '      DATABASE_URL: postgres://prod',
            '  caddy:',
            '    volumes:',
            '      - ./other/Caddyfile:/etc/caddy/Caddyfile:ro',
        ].join('\n');

        expect(findOverrideViolations(drifted)).toEqual(expect.arrayContaining([
            expect.stringContaining('web-1.image'),
            expect.stringContaining('DATABASE_URL'),
            expect.stringContaining('caddy'),
            expect.stringContaining('EMAIL_SERVER'),
        ]));
    });

    it('Rule R7: flags an override that does not route web email to the local mail catcher', () => {
        const realSmtp = [
            'services:',
            '  web-1:',
            '    environment:',
            '      EMAIL_SERVER: smtp.gmail.com',
            '  web-2:',
            '    environment:',
            '      EMAIL_SERVER: mailpit',
            '      EMAIL_PORT: "1025"',
            '  mailpit:',
            '    image: axllent/mailpit:v1.27.0',
        ].join('\n');

        expect(findOverrideViolations(realSmtp)).toEqual(expect.arrayContaining([
            expect.stringContaining('web-1 EMAIL_SERVER'),
            expect.stringContaining('web-1 EMAIL_PORT'),
        ]));
    });
});

describe('replica header never reaches production', () => {
    it('Rule R5: no production deploy file sets EXPOSE_REPLICA_HEADER', () => {
        const files = PRODUCTION_DEPLOY_PATHS.flatMap(listFiles);
        expect(files.length).toBeGreaterThan(3);
        expect(findReplicaHeaderInProduction(files.map((file) => ({file, content: read(file)})))).toEqual([]);
    });

    it('Rule R5: flags a production file that turns the header on', () => {
        expect(findReplicaHeaderInProduction([{file: 'docker-compose.yml', content: '    EXPOSE_REPLICA_HEADER: "1"'}]))
            .toEqual(['docker-compose.yml']);
    });
});
