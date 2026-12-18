import {describe, it, expect} from 'vitest';
import {readFileSync, readdirSync} from 'fs';
import path from 'path';

// B5 — job ตามเวลาเรียกผ่าน network ภายในของ compose เท่านั้น ดู docs/feature/tenant/plan-expiry-reminder-email.md
const root = path.resolve(__dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const cronRoutes = () => readdirSync(path.join(root, 'app/api/cron'), {withFileTypes: true})
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

describe('internal cron endpoints', () => {
    it('Rule N: Caddy refuses /api/cron/* before proxying to the app', () => {
        const caddy = read('deploy/Caddyfile');
        expect(caddy).toMatch(/@cron\s+path\s+\/api\/cron\/\*/);
        const refuse = caddy.search(/respond\s+@cron\s+404/);
        expect(refuse).toBeGreaterThan(-1);
        expect(refuse).toBeLessThan(caddy.indexOf('reverse_proxy'));
    });

    it('the cron container calls the app over the internal network, never through the public domain', () => {
        const compose = read('docker-compose.yml');
        expect(compose).toMatch(/^\s{2}cron:/m);
        const script = read('deploy/cron/run-job.sh');
        expect(script).toContain('http://web-1:3000/api/cron/');
        expect(script).toContain('http://web-2:3000/api/cron/');
        expect(script).not.toMatch(/https?:\/\/\$\{?DOMAIN/);
    });

    it('every cron route is scheduled, and every scheduled job has a route', () => {
        const scheduled = [...read('deploy/cron/crontab').matchAll(/run-job\.sh\s+([\w-]+)/g)].map((m) => m[1]).sort();
        expect(scheduled.length).toBeGreaterThan(0);
        expect(scheduled).toEqual(cronRoutes().sort());
    });

    it('every cron route goes through cronRoute (secret check)', () => {
        for (const job of cronRoutes()) {
            const source = read(`app/api/cron/${job}/route.ts`);
            expect(source, job).toMatch(/export const GET = cronRoute\(/);
            expect(source, job).toContain("export const dynamic = 'force-dynamic'");
        }
    });
});
