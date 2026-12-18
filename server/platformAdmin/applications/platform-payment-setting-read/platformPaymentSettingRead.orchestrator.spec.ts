import {describe, it, expect, vi} from 'vitest';
import {PlatformPaymentSettingReadOrchestrator} from './platformPaymentSettingRead.orchestrator';

describe('PlatformPaymentSettingReadOrchestrator', () => {
    it('returns the stored setting, or null when the admin has not set it yet', async () => {
        const setting = {accountName: 'A', bankName: null, accountNumber: null, promptPayId: '0800000000', lineOaUrl: null};
        const repo = {find: vi.fn().mockResolvedValueOnce(setting).mockResolvedValueOnce(null), save: vi.fn()};
        const orchestrator = new PlatformPaymentSettingReadOrchestrator(repo);

        expect(await orchestrator.execute()).toEqual(setting);
        expect(await orchestrator.execute()).toBeNull();
    });
});
