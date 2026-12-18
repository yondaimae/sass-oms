import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

vi.mock('node:crypto', async (importOriginal) => {
    const actual = await importOriginal<typeof import('node:crypto')>();
    return {...actual, default: actual, timingSafeEqual: vi.fn(actual.timingSafeEqual)};
});

import {timingSafeEqual} from 'node:crypto';
import {cronRoute} from './cronRoute';
import {getAuditContext} from './withTrace';

// B5 — endpoint ของ job ตามเวลา (เรียกจาก container cron ภายใน) ดู docs/feature/tenant/plan-expiry-reminder-email.md
const SECRET = 'x'.repeat(40);
const call = (route: (req: Request) => Promise<Response>, authorization?: string) =>
    route(new Request('http://web-1:3000/api/cron/job', {headers: authorization ? {authorization} : {}}));

describe('cronRoute', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubEnv('CRON_SECRET', SECRET);
    });
    afterEach(() => vi.unstubAllEnvs());

    it('Rule L: returns 401 and does not run the job when the secret is missing or wrong', async () => {
        const job = vi.fn();
        const route = cronRoute(job);
        for (const header of [undefined, 'Bearer wrong', `Bearer ${SECRET}x`, SECRET, `Basic ${SECRET}`]) {
            expect((await call(route, header)).status, String(header)).toBe(401);
        }
        expect(job).not.toHaveBeenCalled();
    });

    it('Rule L: refuses every request when CRON_SECRET is not configured', async () => {
        vi.stubEnv('CRON_SECRET', '');
        const job = vi.fn();
        expect((await call(cronRoute(job), 'Bearer ')).status).toBe(401);
        expect(job).not.toHaveBeenCalled();
    });

    it('Rule L: compares the secret in constant time', async () => {
        await call(cronRoute(vi.fn().mockResolvedValue({})), 'Bearer wrong');
        expect(timingSafeEqual).toHaveBeenCalled();
    });

    it('runs the job with a system audit context and returns its result', async () => {
        let seen: ReturnType<typeof getAuditContext> | undefined;
        const job = vi.fn().mockImplementation(async () => {
            seen = getAuditContext();
            return {claimed: 2};
        });
        const res = await call(cronRoute(job), `Bearer ${SECRET}`);

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({claimed: 2});
        expect(job.mock.calls[0][0]).toBeInstanceOf(Date);
        expect(seen?.traceId).toEqual(expect.any(String));
        expect(seen?.audit).toMatchObject({ip: 'system', userAgent: 'cron'});
        expect(job.mock.calls[0][1]).toBe(seen?.traceId);
        expect(job.mock.calls[0][2]).toEqual(seen?.audit);
    });

    it('Rule M: returns 500 with only a code and trace id when the job throws', async () => {
        const res = await call(cronRoute(vi.fn().mockRejectedValue(new Error('db password=hunter2 failed'))), `Bearer ${SECRET}`);
        expect(res.status).toBe(500);
        const body = await res.json();
        expect(Object.keys(body).sort()).toEqual(['code', 'traceId']);
        expect(JSON.stringify(body)).not.toContain('hunter2');
    });
});
