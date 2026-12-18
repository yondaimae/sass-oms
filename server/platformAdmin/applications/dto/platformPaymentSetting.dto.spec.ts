import {describe, it, expect} from 'vitest';
import {PlatformPaymentSettingUpdateSchema} from './platformPaymentSetting.dto';
import {MessageKeyMap} from '@/messages';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2 (Rule E)
const valid = {accountName: 'บริษัท ตัวอย่าง จำกัด', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0', promptPayId: '0800000000', lineOaUrl: 'https://lin.ee/example',
    sellerBrandName: 'CodeNormal', sellerLegalName: 'นายทดสอบ ใจดี', sellerAddress: '1 ถนนสุขุมวิท กรุงเทพฯ', sellerEmail: 'hello@example.com', sellerLineId: '@codenormal'};

const issueFor = (input: Record<string, unknown>, path: string) => {
    const result = PlatformPaymentSettingUpdateSchema.safeParse(input);
    return result.success ? undefined : result.error.issues.find((issue) => issue.path[0] === path)?.message;
};

describe('PlatformPaymentSettingUpdateSchema', () => {
    it('accepts a full setting', () => {
        expect(PlatformPaymentSettingUpdateSchema.safeParse(valid).success).toBe(true);
    });

    it('accepts an empty form (every field optional — admin fills what the platform uses)', () => {
        const blank = {accountName: '', bankName: '', accountNumber: '', promptPayId: '', lineOaUrl: '', sellerBrandName: '', sellerLegalName: '', sellerAddress: '', sellerEmail: '', sellerLineId: ''};
        expect(PlatformPaymentSettingUpdateSchema.safeParse(blank).success).toBe(true);
    });

    it('Rule E: accepts a 10-digit mobile or 13-digit tax id PromptPay, with dashes or spaces', () => {
        expect(issueFor({...valid, promptPayId: '080-000-0000'}, 'promptPayId')).toBeUndefined();
        expect(issueFor({...valid, promptPayId: '0 0000 00000 00 0'}, 'promptPayId')).toBeUndefined();
    });

    it('Rule E: rejects promptPayId that is not 10 or 13 digits', () => {
        for (const promptPayId of ['080000000', '08000000000', '000000000000', 'abcdefghij']) {
            expect(issueFor({...valid, promptPayId}, 'promptPayId')).toBe(MessageKeyMap.validate.invalidPromptPayId);
        }
    });

    it('rejects a LINE OA link that is not https', () => {
        expect(issueFor({...valid, lineOaUrl: 'http://lin.ee/example'}, 'lineOaUrl')).toBe(MessageKeyMap.validate.invalidHttpsUrl);
        expect(issueFor({...valid, lineOaUrl: 'lin.ee/example'}, 'lineOaUrl')).toBe(MessageKeyMap.validate.invalidHttpsUrl);
    });

    it('rejects a seller email that is not an email address', () => {
        expect(issueFor({...valid, sellerEmail: 'not-an-email'}, 'sellerEmail')).toBe(MessageKeyMap.validate.invalidEmail);
        expect(issueFor({...valid, sellerEmail: ''}, 'sellerEmail')).toBeUndefined();
    });

    it('caps the seller address length so it fits the receipt', () => {
        expect(issueFor({...valid, sellerAddress: 'ก'.repeat(501)}, 'sellerAddress')).toBeDefined();
    });
});
