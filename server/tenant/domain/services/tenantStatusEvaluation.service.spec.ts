import {describe, expect, it} from 'vitest';
import {
    evaluateExpiryReminder,
    evaluateTenantEffectiveStatus,
    evaluateTenantNotice,
    GRACE_PERIOD_DAYS,
    isTenantEffectivelyExpired,
    TRIAL_ENDING_WARNING_DAYS,
} from './tenantStatusEvaluation.service';

describe('evaluateTenantEffectiveStatus()', () => {
    it('returns EXPIRED for a TRIALING tenant whose trialEndsAt has passed (lazy expiry)', () => {
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        expect(evaluateTenantEffectiveStatus({status: 'TRIALING', trialEndsAt: yesterday})).toBe('EXPIRED');
    });

    it('returns TRIALING for a TRIALING tenant whose trialEndsAt has not passed yet', () => {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        expect(evaluateTenantEffectiveStatus({status: 'TRIALING', trialEndsAt: tomorrow})).toBe('TRIALING');
    });

    it('returns TRIALING as-is when trialEndsAt is null', () => {
        expect(evaluateTenantEffectiveStatus({status: 'TRIALING', trialEndsAt: null})).toBe('TRIALING');
    });

    it('passes non-TRIALING statuses through unchanged', () => {
        expect(evaluateTenantEffectiveStatus({status: 'ACTIVE', trialEndsAt: null})).toBe('ACTIVE');
        expect(evaluateTenantEffectiveStatus({status: 'PAST_DUE', trialEndsAt: null})).toBe('PAST_DUE');
        expect(evaluateTenantEffectiveStatus({status: 'EXPIRED', trialEndsAt: null})).toBe('EXPIRED');
        expect(evaluateTenantEffectiveStatus({status: 'CANCELED', trialEndsAt: null})).toBe('CANCELED');
    });
});

const DAY = 24 * 60 * 60 * 1000;

describe('isTenantEffectivelyExpired()', () => {
    it('is true for EXPIRED and CANCELED', () => {
        expect(isTenantEffectivelyExpired({status: 'EXPIRED', trialEndsAt: null})).toBe(true);
        expect(isTenantEffectivelyExpired({status: 'CANCELED', trialEndsAt: null})).toBe(true);
    });

    it('is true for a TRIALING tenant past trialEndsAt (lazy expiry)', () => {
        expect(isTenantEffectivelyExpired({status: 'TRIALING', trialEndsAt: new Date(Date.now() - DAY)})).toBe(true);
    });

    it('is false for ACTIVE, PAST_DUE and an unexpired TRIALING tenant', () => {
        expect(isTenantEffectivelyExpired({status: 'ACTIVE', trialEndsAt: null})).toBe(false);
        expect(isTenantEffectivelyExpired({status: 'PAST_DUE', trialEndsAt: null})).toBe(false);
        expect(isTenantEffectivelyExpired({status: 'TRIALING', trialEndsAt: new Date(Date.now() + 10 * DAY)})).toBe(false);
    });
});

describe('evaluateTenantNotice()', () => {
    it('Rule A: returns EXPIRED for an expired/canceled/lazy-expired tenant', () => {
        expect(evaluateTenantNotice({status: 'EXPIRED', trialEndsAt: null})).toEqual({type: 'EXPIRED'});
        expect(evaluateTenantNotice({status: 'CANCELED', trialEndsAt: null})).toEqual({type: 'EXPIRED'});
        expect(evaluateTenantNotice({status: 'TRIALING', trialEndsAt: new Date(Date.now() - DAY)})).toEqual({type: 'EXPIRED'});
    });

    it('Rule B: returns TRIAL_ENDING with the days left when the trial ends within the warning window', () => {
        expect(evaluateTenantNotice({status: 'TRIALING', trialEndsAt: new Date(Date.now() + 2 * DAY)}))
            .toEqual({type: 'TRIAL_ENDING', daysLeft: 2});
    });

    it('Rule B: rounds a partial day up so the last day still reads as 1 day left', () => {
        expect(evaluateTenantNotice({status: 'TRIALING', trialEndsAt: new Date(Date.now() + 3 * 60 * 60 * 1000)}))
            .toEqual({type: 'TRIAL_ENDING', daysLeft: 1});
    });

    it('Rule B: the warning window is inclusive of exactly TRIAL_ENDING_WARNING_DAYS days', () => {
        expect(evaluateTenantNotice({
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + TRIAL_ENDING_WARNING_DAYS * DAY),
        })).toEqual({type: 'TRIAL_ENDING', daysLeft: TRIAL_ENDING_WARNING_DAYS});
    });

    it('Rule C: returns null while the trial still has more than the warning window left', () => {
        expect(evaluateTenantNotice({
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + (TRIAL_ENDING_WARNING_DAYS + 1) * DAY),
        })).toBeNull();
    });

    it('Rule C: returns null for ACTIVE/PAST_DUE and for a TRIALING tenant with no trialEndsAt', () => {
        expect(evaluateTenantNotice({status: 'ACTIVE', trialEndsAt: null})).toBeNull();
        expect(evaluateTenantNotice({status: 'PAST_DUE', trialEndsAt: null})).toBeNull();
        expect(evaluateTenantNotice({status: 'TRIALING', trialEndsAt: null})).toBeNull();
    });

    it('Rule C: never warns about trial ending for an ACTIVE tenant that still has an old trialEndsAt', () => {
        expect(evaluateTenantNotice({status: 'ACTIVE', trialEndsAt: new Date(Date.now() + DAY)})).toBeNull();
    });
});

// ===== แผนที่จ่ายเงินแล้ว (ACTIVE + currentPeriodEnd) + grace period — docs/feature/tenant/paid-plan-expiry.md =====
describe('paid plan expiry (ACTIVE + currentPeriodEnd)', () => {
    const active = (currentPeriodEnd: Date | null) => ({status: 'ACTIVE' as const, trialEndsAt: null, currentPeriodEnd});
    const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);

    it('Rule A: an ACTIVE plan well before currentPeriodEnd is ACTIVE, not blocked, no notice', () => {
        const ctx = active(daysFromNow(10));
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('ACTIVE');
        expect(isTenantEffectivelyExpired(ctx)).toBe(false);
        expect(evaluateTenantNotice(ctx)).toBeNull();
    });

    it('Rule B: warns PLAN_ENDING with days left when the paid period ends within the warning window', () => {
        expect(evaluateTenantNotice(active(daysFromNow(2)))).toEqual({type: 'PLAN_ENDING', daysLeft: 2});
        expect(evaluateTenantNotice(active(new Date(Date.now() + 3 * 60 * 60 * 1000)))).toEqual({type: 'PLAN_ENDING', daysLeft: 1});
        expect(evaluateTenantNotice(active(daysFromNow(TRIAL_ENDING_WARNING_DAYS)))).toEqual({type: 'PLAN_ENDING', daysLeft: TRIAL_ENDING_WARNING_DAYS});
        expect(evaluateTenantNotice(active(daysFromNow(TRIAL_ENDING_WARNING_DAYS + 1)))).toBeNull();
    });

    it('Rule C: just past currentPeriodEnd is PAST_DUE (grace) — NOT blocked — with grace days left', () => {
        const ctx = active(daysFromNow(-1));
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('PAST_DUE');
        expect(isTenantEffectivelyExpired(ctx)).toBe(false);
        expect(evaluateTenantNotice(ctx)).toEqual({type: 'PAST_DUE', graceDaysLeft: 2});
    });

    it('Rule C: the last hour of the grace period still reads as 1 day left and is not blocked', () => {
        const ctx = active(new Date(Date.now() - GRACE_PERIOD_DAYS * DAY + 60 * 60 * 1000));
        expect(isTenantEffectivelyExpired(ctx)).toBe(false);
        expect(evaluateTenantNotice(ctx)).toEqual({type: 'PAST_DUE', graceDaysLeft: 1});
    });

    it('Rule D: once the full grace period has passed the plan is EXPIRED and blocked', () => {
        const ctx = active(daysFromNow(-GRACE_PERIOD_DAYS));
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('EXPIRED');
        expect(isTenantEffectivelyExpired(ctx)).toBe(true);
        expect(evaluateTenantNotice(ctx)).toEqual({type: 'EXPIRED'});
    });

    it('Rule D: the grace period is GRACE_PERIOD_DAYS = 3', () => {
        expect(GRACE_PERIOD_DAYS).toBe(3);
    });

    it('Rule E: an ACTIVE plan with no currentPeriodEnd never expires (internal / Reference plans)', () => {
        const ctx = active(null);
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('ACTIVE');
        expect(isTenantEffectivelyExpired(ctx)).toBe(false);
        expect(evaluateTenantNotice(ctx)).toBeNull();
    });

    it('Rule F: a trial gets NO grace — expired the moment trialEndsAt passes', () => {
        const ctx = {status: 'TRIALING' as const, trialEndsAt: new Date(Date.now() - 60 * 1000), currentPeriodEnd: null};
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('EXPIRED');
        expect(isTenantEffectivelyExpired(ctx)).toBe(true);
    });

    it('Rule F: currentPeriodEnd never affects a trial (paid rules apply to paid plans only)', () => {
        const ctx = {status: 'TRIALING' as const, trialEndsAt: daysFromNow(20), currentPeriodEnd: daysFromNow(-10)};
        expect(evaluateTenantEffectiveStatus(ctx)).toBe('TRIALING');
        expect(isTenantEffectivelyExpired(ctx)).toBe(false);
    });

    it('Rule G: a persisted PAST_DUE follows the same currentPeriodEnd rules as ACTIVE', () => {
        expect(evaluateTenantEffectiveStatus({status: 'PAST_DUE', trialEndsAt: null, currentPeriodEnd: daysFromNow(-1)})).toBe('PAST_DUE');
        expect(evaluateTenantEffectiveStatus({status: 'PAST_DUE', trialEndsAt: null, currentPeriodEnd: daysFromNow(-4)})).toBe('EXPIRED');
    });

    it('Rule G: a persisted EXPIRED/CANCELED stays blocked even if currentPeriodEnd is in the future', () => {
        expect(isTenantEffectivelyExpired({status: 'EXPIRED', trialEndsAt: null, currentPeriodEnd: daysFromNow(10)})).toBe(true);
        expect(isTenantEffectivelyExpired({status: 'CANCELED', trialEndsAt: null, currentPeriodEnd: daysFromNow(10)})).toBe(true);
    });

    it('Rule H: the EXPIRED notice and the backend block always agree, for every status/date combination', () => {
        const statuses = ['TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELED'] as const;
        const dates = [null, daysFromNow(-10), daysFromNow(-3), daysFromNow(-1), daysFromNow(1), daysFromNow(10)];
        for (const status of statuses) {
            for (const trialEndsAt of dates) {
                for (const currentPeriodEnd of dates) {
                    const ctx = {status, trialEndsAt, currentPeriodEnd};
                    expect(evaluateTenantNotice(ctx)?.type === 'EXPIRED').toBe(isTenantEffectivelyExpired(ctx));
                }
            }
        }
    });
});

// B5 — อีเมลเตือนหมดอายุ ดู docs/feature/tenant/plan-expiry-reminder-email.md
describe('evaluateExpiryReminder()', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const NOW = Date.UTC(2026, 9, 10, 2, 0, 0); // 10 ต.ค. 2026 09:00 เวลาไทย
    const at = (days: number) => new Date(NOW + days * DAY);

    it('Rule A: sends ENDING_SOON when a trial has 3 days or less left', () => {
        const trialEndsAt = at(2.5);
        expect(evaluateExpiryReminder({status: 'TRIALING', trialEndsAt}, NOW))
            .toEqual({stage: 'ENDING_SOON', periodEnd: trialEndsAt, daysLeft: 3, isTrial: true});
        expect(evaluateExpiryReminder({status: 'TRIALING', trialEndsAt: at(TRIAL_ENDING_WARNING_DAYS)}, NOW)?.stage).toBe('ENDING_SOON');
    });

    it('Rule A: sends nothing when a trial has more than 3 days left', () => {
        expect(evaluateExpiryReminder({status: 'TRIALING', trialEndsAt: at(3.1)}, NOW)).toBeNull();
    });

    it('Rule B: sends ENDING_SOON when a paid plan has 3 days or less left', () => {
        const currentPeriodEnd = at(1);
        expect(evaluateExpiryReminder({status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd}, NOW))
            .toEqual({stage: 'ENDING_SOON', periodEnd: currentPeriodEnd, daysLeft: 1, isTrial: false});
        expect(evaluateExpiryReminder({status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: at(10)}, NOW)).toBeNull();
    });

    it('Rule C: sends ENDED when a trial has expired', () => {
        const trialEndsAt = at(-1);
        expect(evaluateExpiryReminder({status: 'TRIALING', trialEndsAt}, NOW))
            .toEqual({stage: 'ENDED', periodEnd: trialEndsAt, daysLeft: 0, isTrial: true});
    });

    it('Rule C: sends ENDED with grace days left when a paid plan enters the grace period', () => {
        const currentPeriodEnd = at(-1);
        expect(evaluateExpiryReminder({status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd}, NOW))
            .toEqual({stage: 'ENDED', periodEnd: currentPeriodEnd, daysLeft: GRACE_PERIOD_DAYS - 1, isTrial: false});
    });

    it('Rule D: sends nothing for plans without an end date or canceled tenants', () => {
        expect(evaluateExpiryReminder({status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: null}, NOW)).toBeNull();
        expect(evaluateExpiryReminder({status: 'CANCELED', trialEndsAt: null, currentPeriodEnd: at(1)}, NOW)).toBeNull();
        expect(evaluateExpiryReminder({status: 'EXPIRED', trialEndsAt: at(-1)}, NOW)).toBeNull();
        // แผนจ่ายเงินที่เลยช่วงผ่อนผันแล้ว — เตือนครบ 2 ครั้งไปแล้ว ไม่มีครั้งที่ 3
        expect(evaluateExpiryReminder({status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: at(-GRACE_PERIOD_DAYS - 1)}, NOW)).toBeNull();
    });

    it('Rule E: agrees with evaluateTenantNotice for every status', () => {
        const statuses = ['TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELED'] as const;
        for (const status of statuses) {
            for (const offset of [-5, -2.5, -1, -0.1, 0.1, 1, 2.9, 3, 3.5, 10]) {
                const ctx = {status, trialEndsAt: status === 'TRIALING' ? at(offset) : null, currentPeriodEnd: status === 'TRIALING' ? null : at(offset)};
                const notice = evaluateTenantNotice(ctx, NOW);
                const reminder = evaluateExpiryReminder(ctx, NOW);
                const label = `${status} ${offset}d`;
                if (notice?.type === 'TRIAL_ENDING' || notice?.type === 'PLAN_ENDING') {
                    expect(reminder, label).toMatchObject({stage: 'ENDING_SOON', daysLeft: notice.daysLeft});
                } else if (notice?.type === 'PAST_DUE') {
                    expect(reminder, label).toMatchObject({stage: 'ENDED', daysLeft: notice.graceDaysLeft});
                } else if (notice?.type === 'EXPIRED' && status === 'TRIALING') {
                    expect(reminder, label).toMatchObject({stage: 'ENDED', isTrial: true});
                } else {
                    expect(reminder, label).toBeNull();
                }
            }
        }
    });
});
