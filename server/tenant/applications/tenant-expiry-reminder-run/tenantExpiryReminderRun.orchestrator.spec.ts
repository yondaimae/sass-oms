import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantExpiryReminderRunOrchestrator} from './tenantExpiryReminderRun.orchestrator';
import {ExpiryReminderCandidate, ITenantExpiryReminderRepository} from '@/server/tenant/domain/repositories/tenantExpiryReminder.repository';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';
import {TenantExpiryReminderDueEvent} from '@/server/tenant/domain/events/tenantExpiryReminderDue.event';
import {GRACE_PERIOD_DAYS, TRIAL_ENDING_WARNING_DAYS} from '@/server/tenant/domain/services/tenantStatusEvaluation.service';

// B5 — docs/feature/tenant/plan-expiry-reminder-email.md
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(Date.UTC(2026, 9, 10, 2, 0, 0));
const at = (days: number) => new Date(NOW.getTime() + days * DAY);

const trialEndingSoon: ExpiryReminderCandidate = {tenantId: 't-trial', planName: 'FreeTrial', status: 'TRIALING', trialEndsAt: at(2), currentPeriodEnd: null};
const paidInGrace: ExpiryReminderCandidate = {tenantId: 't-paid', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: at(-1)};
const paidFarAway: ExpiryReminderCandidate = {tenantId: 't-far', planName: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: at(3.5)};

describe('TenantExpiryReminderRunOrchestrator', () => {
    let repo: ITenantExpiryReminderRepository;
    let eventBus: IEventBus;
    let orchestrator: TenantExpiryReminderRunOrchestrator;

    beforeEach(() => {
        repo = {
            findCandidates: vi.fn().mockResolvedValue([trialEndingSoon, paidInGrace, paidFarAway]),
            claim: vi.fn().mockImplementation(async (keys) => keys),
        };
        eventBus = {publish: vi.fn().mockResolvedValue(undefined), subscribe: vi.fn(), unsubscribe: vi.fn()} as unknown as IEventBus;
        orchestrator = new TenantExpiryReminderRunOrchestrator(repo, eventBus);
    });

    it('Rule H: asks only for tenants whose period ends within the reminder window', async () => {
        await orchestrator.execute(NOW);
        expect(repo.findCandidates).toHaveBeenCalledWith(at(-(GRACE_PERIOD_DAYS + 1)), at(TRIAL_ENDING_WARNING_DAYS));
    });

    it('claims one reminder per tenant that is due, in a single call', async () => {
        await orchestrator.execute(NOW);
        expect(repo.claim).toHaveBeenCalledTimes(1);
        expect(repo.claim).toHaveBeenCalledWith([
            {tenantId: 't-trial', stage: 'ENDING_SOON', periodEnd: trialEndingSoon.trialEndsAt},
            {tenantId: 't-paid', stage: 'ENDED', periodEnd: paidInGrace.currentPeriodEnd},
        ]);
    });

    it('Rule F: publishes only for reminders that were newly claimed', async () => {
        // t-trial ถูกจองไปแล้วในรอบก่อน — claim คืนแค่ t-paid
        vi.mocked(repo.claim).mockImplementationOnce(async (keys) => keys.filter((k) => k.tenantId === 't-paid'));
        const result = await orchestrator.execute(NOW);

        expect(eventBus.publish).toHaveBeenCalledTimes(1);
        const event = vi.mocked(eventBus.publish).mock.calls[0][0] as TenantExpiryReminderDueEvent;
        expect(event).toBeInstanceOf(TenantExpiryReminderDueEvent);
        expect(event).toMatchObject({tenantId: 't-paid', planName: 'Basic', stage: 'ENDED', daysLeft: GRACE_PERIOD_DAYS - 1, isTrial: false});
        expect(result).toEqual({evaluated: 3, due: 2, claimed: 1});
    });

    it('Rule G: claims a new reminder when periodEnd changes after renewal', async () => {
        const renewed = {...paidInGrace, currentPeriodEnd: at(2)}; // ต่ออายุแล้ว รอบใหม่ใกล้หมดอีก
        vi.mocked(repo.findCandidates).mockResolvedValueOnce([renewed]);
        await orchestrator.execute(NOW);
        expect(repo.claim).toHaveBeenCalledWith([{tenantId: 't-paid', stage: 'ENDING_SOON', periodEnd: renewed.currentPeriodEnd}]);
    });

    it('does not claim or publish anything when no tenant is due', async () => {
        vi.mocked(repo.findCandidates).mockResolvedValueOnce([paidFarAway]);
        expect(await orchestrator.execute(NOW)).toEqual({evaluated: 1, due: 0, claimed: 0});
        expect(repo.claim).not.toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });
});
