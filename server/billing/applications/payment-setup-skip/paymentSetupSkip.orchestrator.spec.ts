import {describe, it, expect, vi} from 'vitest';
import {PaymentSetupSkipOrchestrator} from './paymentSetupSkip.orchestrator';
import {IPaymentSetupSettingRepository} from '@/server/billing/domain/repositories/paymentSetupSetting.repository';

const makeRepo = (): IPaymentSetupSettingRepository => ({isSkipped: vi.fn(), markSkipped: vi.fn()});

// K9-1 — ข้ามขั้นช่องทางชำระเงิน (docs/keen/k9-onboarding-skip-payment-plan.md)
describe('PaymentSetupSkipOrchestrator', () => {
    it('Rule A1: marks the payment step as skipped for the caller workspace and actor', async () => {
        const repo = makeRepo();

        await new PaymentSetupSkipOrchestrator(repo).execute({workSpaceId: 'ws-1', actorId: 'actor-1'});

        expect(repo.markSkipped).toHaveBeenCalledWith('ws-1', 'actor-1');
    });

    it('Rule A5: skipping again is allowed (idempotent — the repository keeps the first skippedAt)', async () => {
        const repo = makeRepo();
        const orchestrator = new PaymentSetupSkipOrchestrator(repo);

        await orchestrator.execute({workSpaceId: 'ws-1', actorId: 'actor-1'});
        await expect(orchestrator.execute({workSpaceId: 'ws-1', actorId: 'actor-1'})).resolves.toBeUndefined();
        expect(repo.markSkipped).toHaveBeenCalledTimes(2);
    });
});
