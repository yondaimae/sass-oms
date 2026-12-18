import {describe, it, expect, vi} from 'vitest';
import {TenantSupportContactReadOrchestrator} from './tenantSupportContactRead.orchestrator';

// ช่องทางติดต่อเจ้าหน้าที่ (LINE OA) บนหน้าแผน — อ่านจากค่าที่แอดมินตั้งไว้ที่ /admin/payment-settings (APP-01)
const SETTING = {accountName: 'A', bankName: 'B', accountNumber: '000', promptPayId: '0800000000', lineOaUrl: 'https://lin.ee/x'};

describe('TenantSupportContactReadOrchestrator', () => {
    it('returns only the LINE OA link — never the bank account or PromptPay (shown to every role)', async () => {
        const orchestrator = new TenantSupportContactReadOrchestrator({findPaymentSetting: vi.fn().mockResolvedValue(SETTING)});
        expect(await orchestrator.execute()).toEqual({lineOaUrl: 'https://lin.ee/x'});
    });

    it('returns a null link when the platform has not set one (or no setting at all)', async () => {
        expect(await new TenantSupportContactReadOrchestrator({findPaymentSetting: vi.fn().mockResolvedValue({...SETTING, lineOaUrl: null})}).execute())
            .toEqual({lineOaUrl: null});
        expect(await new TenantSupportContactReadOrchestrator({findPaymentSetting: vi.fn().mockResolvedValue(null)}).execute())
            .toEqual({lineOaUrl: null});
    });
});
