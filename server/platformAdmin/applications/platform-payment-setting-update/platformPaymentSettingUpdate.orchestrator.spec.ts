import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlatformPaymentSettingUpdateOrchestrator} from './platformPaymentSettingUpdate.orchestrator';
import {IPlatformPaymentSettingRepository, PlatformPaymentSetting} from '@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2
const EMPTY: PlatformPaymentSetting = {accountName: null, bankName: null, accountNumber: null, promptPayId: null, lineOaUrl: null, sellerBrandName: null, sellerLegalName: null, sellerAddress: null, sellerEmail: null, sellerLineId: null};
const command = {accountName: ' บริษัท ตัวอย่าง ', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0', promptPayId: '080-000-0000', lineOaUrl: '',
    sellerBrandName: '', sellerLegalName: '', sellerAddress: '', sellerEmail: '', sellerLineId: '', actorId: 'admin-1'};

describe('PlatformPaymentSettingUpdateOrchestrator', () => {
    let repo: IPlatformPaymentSettingRepository;

    beforeEach(() => {
        repo = {find: vi.fn(), save: vi.fn().mockImplementation(async (setting) => setting)};
    });

    it('saves trimmed values, PromptPay as digits only and blank fields as null', async () => {
        vi.mocked(repo.find).mockResolvedValueOnce(null);

        await new PlatformPaymentSettingUpdateOrchestrator(repo).execute(command);

        expect(repo.save).toHaveBeenCalledWith({
            accountName: 'บริษัท ตัวอย่าง', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0',
            promptPayId: '0800000000', lineOaUrl: null, sellerBrandName: null, sellerLegalName: null, sellerAddress: null, sellerEmail: null, sellerLineId: null,
        }, 'admin-1');
    });

    it('returns only the names of the fields that changed (never the values)', async () => {
        vi.mocked(repo.find).mockResolvedValueOnce({...EMPTY, accountName: 'บริษัท ตัวอย่าง', bankName: 'ธนาคารตัวอย่าง'});

        const result = await new PlatformPaymentSettingUpdateOrchestrator(repo).execute(command);

        expect(result).toEqual({changedFields: ['accountNumber', 'promptPayId']});
    });

    it('treats a first-time save as every filled field changed', async () => {
        vi.mocked(repo.find).mockResolvedValueOnce(null);

        const result = await new PlatformPaymentSettingUpdateOrchestrator(repo).execute(command);

        expect(result.changedFields).toEqual(['accountName', 'bankName', 'accountNumber', 'promptPayId']);
    });

    // ข้อมูลผู้ขายบนใบเสร็จ (D1 — แก้ในหน้าแอดมิน ไม่ต้อง deploy) docs/feature/tenant/plan-purchase-receipt.md
    it('saves the trimmed seller details shown on receipts and reports which ones changed', async () => {
        vi.mocked(repo.find).mockResolvedValueOnce({...EMPTY, sellerBrandName: 'CodeNormal'});

        const result = await new PlatformPaymentSettingUpdateOrchestrator(repo).execute({
            ...command, accountName: '', bankName: '', accountNumber: '', promptPayId: '',
            sellerBrandName: ' CodeNormal ', sellerLegalName: ' นายทดสอบ ใจดี ', sellerAddress: '1 ถนนสุขุมวิท\nกรุงเทพฯ',
            sellerEmail: ' Hello@Example.com ', sellerLineId: '@codenormal',
        });

        expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({
            sellerBrandName: 'CodeNormal', sellerLegalName: 'นายทดสอบ ใจดี', sellerAddress: '1 ถนนสุขุมวิท\nกรุงเทพฯ',
            sellerEmail: 'hello@example.com', sellerLineId: '@codenormal',
        }), 'admin-1');
        expect(result.changedFields).toEqual(['sellerLegalName', 'sellerAddress', 'sellerEmail', 'sellerLineId']);
    });
});
