import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlatformAdminPublicService} from './platformAdminPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({getAuditContext: vi.fn()}));
import {getAuditContext} from '@/server/share/libs/traceContext';

const listContactsUseCase = {handle: vi.fn()};
const paymentSettingReadUseCase = {handle: vi.fn()};
const service = () => new PlatformAdminPublicService(listContactsUseCase as any, paymentSettingReadUseCase as any);

describe('PlatformAdminPublicService', () => {
    beforeEach(() => vi.clearAllMocks());

    it('listPlatformAdminRecipients goes through its use case with the traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'}});
        listContactsUseCase.handle.mockResolvedValueOnce([{name: 'A B', email: 'a@x.com'}]);

        const result = await service().listPlatformAdminRecipients();

        expect(listContactsUseCase.handle).toHaveBeenCalledWith('trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
        expect(result).toEqual([{name: 'A B', email: 'a@x.com'}]);
    });

    // APP-01 — tenant อ่านช่องทางรับเงินผ่าน read use case เสมอ (ไม่เรียก repository ตรง ไม่ cache)
    it('findPaymentSetting goes through the read use case with the traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'}});
        const setting = {accountName: 'A', bankName: 'B', accountNumber: '000', promptPayId: null, lineOaUrl: null};
        paymentSettingReadUseCase.handle.mockResolvedValueOnce(setting);

        expect(await service().findPaymentSetting()).toEqual(setting);
        expect(paymentSettingReadUseCase.handle).toHaveBeenCalledWith('trace-2', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
    });

    // ใบเสร็จรับเงิน — tenant อ่านข้อมูลผู้ขายค่าล่าสุดผ่าน read use case เดียวกัน (ไม่ cache) docs/feature/tenant/plan-purchase-receipt.md
    it('findSellerProfile maps the seller fields of the setting read through the use case', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'}});
        paymentSettingReadUseCase.handle.mockResolvedValueOnce({
            accountName: 'A', bankName: 'B', accountNumber: '000', promptPayId: null, lineOaUrl: null,
            sellerBrandName: 'CodeNormal', sellerLegalName: 'นายทดสอบ', sellerAddress: '1 ถนน', sellerEmail: 'a@example.com', sellerLineId: null,
        });

        expect(await service().findSellerProfile()).toEqual({
            brandName: 'CodeNormal', legalName: 'นายทดสอบ', address: '1 ถนน', email: 'a@example.com', lineId: null,
        });
        expect(paymentSettingReadUseCase.handle).toHaveBeenCalledWith('trace-3', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
    });

    it('findSellerProfile answers null when the platform has never been configured', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-4', audit: undefined});
        paymentSettingReadUseCase.handle.mockResolvedValueOnce(null);
        expect(await service().findSellerProfile()).toBeNull();
    });
});
