import {describe, it, expect} from 'vitest';
import {assertE2eDatabase, keepPlanActiveUpdate, E2E_PLAN_MIN_DAYS_LEFT, E2E_PLAN_EXTEND_DAYS} from './e2eTenantPlanGuard';
import {evaluateTenantEffectiveStatus} from '@/server/tenant/domain/services/tenantStatusEvaluation.service';

// release v0.10.0 ข้อ 5 — global setup คงแผนของ tenant E2E ให้ active บน dev/local เท่านั้น ที่อื่นหยุดทันที
// ดู docs/fix/e2e/keep-e2e-tenant-plan-active.md
const DAY = 86_400_000;
const NOW = new Date('2026-11-30T03:00:00Z');

const supabase = (ref: string) => ({
    databaseUrl: `postgresql://postgres.${ref}:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`,
    supabaseUrl: `https://${ref}.supabase.co`,
});
const refs = {dev: 'devref', staging: 'stagingref', prod: 'prodref'};

describe('assertE2eDatabase', () => {
    it('Rule A: allows the dev Supabase project named in .env.dev', () => {
        expect(assertE2eDatabase({...supabase('devref'), refs})).toBe('dev');
    });

    it('Rule A: allows a local database (local Supabase on loopback)', () => {
        expect(assertE2eDatabase({
            databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
            supabaseUrl: 'http://127.0.0.1:54321',
            refs: {},
        })).toBe('local');
    });

    it('Rule B: refuses staging and prod by name, before anything is written', () => {
        expect(() => assertE2eDatabase({...supabase('stagingref'), refs})).toThrow(/staging/);
        expect(() => assertE2eDatabase({...supabase('prodref'), refs})).toThrow(/prod/);
    });

    it('Rule B: refuses an unknown project, and refuses when .env.dev cannot confirm dev', () => {
        expect(() => assertE2eDatabase({...supabase('otherref'), refs})).toThrow(/not the dev project/);
        expect(() => assertE2eDatabase({...supabase('devref'), refs: {staging: 'stagingref'}})).toThrow(/\.env\.dev/);
    });

    it('Rule B: refuses a local database URL paired with a remote Supabase (mixed setup)', () => {
        expect(() => assertE2eDatabase({
            databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
            supabaseUrl: 'https://prodref.supabase.co',
            refs,
        })).toThrow();
    });

    it('Rule B: error messages never contain the database password', () => {
        try {
            assertE2eDatabase({...supabase('prodref'), refs});
        } catch (error) {
            expect(String(error)).not.toContain('secret');
        }
    });
});

describe('keepPlanActiveUpdate', () => {
    const paid = {status: 'ACTIVE' as const, trialEndsAt: null, currentPeriodEnd: new Date(NOW.getTime() + 20 * DAY)};

    it('Rule C: leaves a paid plan alone while it has enough days left', () => {
        expect(keepPlanActiveUpdate(paid, NOW)).toBeNull();
    });

    it('Rule C: extends a paid plan that is ending, past due or expired, and the result is ACTIVE with no warning banner', () => {
        const cases = [
            {...paid, currentPeriodEnd: new Date(NOW.getTime() + (E2E_PLAN_MIN_DAYS_LEFT - 1) * DAY)},
            {...paid, currentPeriodEnd: new Date(NOW.getTime() - DAY)},
            {...paid, status: 'EXPIRED' as const, currentPeriodEnd: new Date(NOW.getTime() - 40 * DAY)},
            {...paid, status: 'PAST_DUE' as const, currentPeriodEnd: new Date(NOW.getTime() - 2 * DAY)},
        ];
        for (const tenant of cases) {
            const update = keepPlanActiveUpdate(tenant, NOW);
            expect(update).toEqual({status: 'ACTIVE', currentPeriodEnd: new Date(NOW.getTime() + E2E_PLAN_EXTEND_DAYS * DAY)});
            expect(evaluateTenantEffectiveStatus({...tenant, ...update!}, NOW.getTime())).toBe('ACTIVE');
        }
    });

    it('Rule C: a plan with no end date never expires — leaves it alone', () => {
        expect(keepPlanActiveUpdate({...paid, currentPeriodEnd: null}, NOW)).toBeNull();
    });

    it('Rule C: extends an ending or expired trial without turning it into a paid plan', () => {
        const trial = {status: 'TRIALING' as const, trialEndsAt: new Date(NOW.getTime() - DAY), currentPeriodEnd: null};
        expect(keepPlanActiveUpdate(trial, NOW)).toEqual({trialEndsAt: new Date(NOW.getTime() + E2E_PLAN_EXTEND_DAYS * DAY)});
        expect(keepPlanActiveUpdate({...trial, trialEndsAt: new Date(NOW.getTime() + 20 * DAY)}, NOW)).toBeNull();
    });

    it('Rule C: refuses a canceled tenant instead of reviving it', () => {
        expect(() => keepPlanActiveUpdate({...paid, status: 'CANCELED'}, NOW)).toThrow(/CANCELED/);
    });
});
