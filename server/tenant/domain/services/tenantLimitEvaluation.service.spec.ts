import {describe, it, expect} from 'vitest';
import {TenantLimitEvaluationService} from './tenantLimitEvaluation.service';
import {TenantFeatureLimitContext} from '@/server/tenant/domain/repositories/tenant.repository';

const makeContext = (overrides: Partial<TenantFeatureLimitContext> = {}): TenantFeatureLimitContext => ({
    status: 'ACTIVE',
    trialEndsAt: null,
    currentPeriodEnd: null,
    overrideAllowed: null,
    overrideValue: null,
    planLimitValue: 10,
    ...overrides,
});

describe('TenantLimitEvaluationService.evaluate()', () => {
    const service = new TenantLimitEvaluationService();

    it('treats a TRIALING tenant past trialEndsAt as EXPIRED without a status update', () => {
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const result = service.evaluate(makeContext({status: 'TRIALING', trialEndsAt: yesterday}), 0, 1);
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('allows a TRIALING tenant whose trialEndsAt has not passed yet, within the plan limit', () => {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const result = service.evaluate(makeContext({status: 'TRIALING', trialEndsAt: tomorrow}), 3, 1);
        expect(result).toEqual({allowed: true});
    });

    it('blocks when tenant status is EXPIRED regardless of count', () => {
        const result = service.evaluate(makeContext({status: 'EXPIRED', planLimitValue: null}), 0, 1);
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('blocks when tenant status is CANCELED', () => {
        const result = service.evaluate(makeContext({status: 'CANCELED'}), 0, 1);
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('blocks exceeding the plan limit', () => {
        const result = service.evaluate(makeContext({planLimitValue: 10}), 10, 1);
        expect(result).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('allows landing exactly on the plan limit (boundary)', () => {
        const result = service.evaluate(makeContext({planLimitValue: 10}), 9, 1);
        expect(result).toEqual({allowed: true});
    });

    it('uses TenantFeatureOverride.value instead of the plan FeatureLimit when an override exists', () => {
        const result = service.evaluate(
            makeContext({planLimitValue: 10, overrideAllowed: true, overrideValue: 15}), 10, 1,
        );
        expect(result).toEqual({allowed: true});
    });

    it('blocks entirely when TenantFeatureOverride.allowed is false', () => {
        const result = service.evaluate(
            makeContext({planLimitValue: 10, overrideAllowed: false, overrideValue: null}), 0, 1,
        );
        expect(result).toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    it('never blocks for a plan with no FeatureLimit row (unlimited)', () => {
        const result = service.evaluate(makeContext({planLimitValue: null}), 9999, 500);
        expect(result).toEqual({allowed: true});
    });

    it('Rule D (paid plan): blocks an ACTIVE tenant once currentPeriodEnd + 3 days grace has passed', () => {
        const expired = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
        const result = service.evaluate(makeContext({status: 'ACTIVE', currentPeriodEnd: expired}), 0, 1);
        expect(result).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('Rule C (paid plan): still applies the normal plan limit during the grace period (not blocked as expired)', () => {
        const justEnded = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
        expect(service.evaluate(makeContext({status: 'ACTIVE', currentPeriodEnd: justEnded}), 0, 1)).toEqual({allowed: true});
        expect(service.evaluate(makeContext({status: 'ACTIVE', currentPeriodEnd: justEnded, planLimitValue: 10}), 10, 1))
            .toEqual({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
    });

    // เพิ่มคนที่ถือ seat อยู่แล้วเข้า workspace อื่น = ขอ 0 seat — docs/feature/users/add-existing-member-to-workspace.md
    it('Rule F: reports TENANT_EXPIRED even when zero seats are requested', () => {
        expect(service.evaluate(makeContext({status: 'EXPIRED'}), 3, 0)).toEqual({allowed: false, reason: 'TENANT_EXPIRED'});
    });

    it('Rule G: allows zero requested seats when the tenant is exactly at its limit', () => {
        expect(service.evaluate(makeContext({planLimitValue: 10}), 10, 0)).toEqual({allowed: true});
    });
});

