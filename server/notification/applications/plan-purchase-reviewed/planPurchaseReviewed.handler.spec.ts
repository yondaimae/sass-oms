import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlanPurchaseReviewedHandler} from './planPurchaseReviewed.handler';
import {NotificationDispatcher} from '@/server/notification/domain/services/notificationDispatcher.service';
import {IProfileRecipientRepository} from '@/server/notification/domain/contracts/profileRecipient.repository';
import {PlanPurchaseReviewedEvent} from '@/server/tenant/domain/events/planPurchaseReviewed.event';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

const BASE_URL = 'https://app.test';
const approved = new PlanPurchaseReviewedEvent('purchase-1', 'tenant-1', 'Default', 'APPROVED', 'Basic', new Date('2026-10-24T05:00:00.000Z'), null, 'owner-1');
const rejected = new PlanPurchaseReviewedEvent('purchase-1', 'tenant-1', 'Default', 'REJECTED', 'Basic', null, 'ยอดโอนไม่ตรงกับราคาแผน', 'owner-1');

describe('PlanPurchaseReviewedHandler', () => {
    let dispatcher: NotificationDispatcher;
    let profiles: IProfileRecipientRepository;
    let logger: ILogger;
    let handler: PlanPurchaseReviewedHandler;

    beforeEach(() => {
        dispatcher = {notify: vi.fn().mockResolvedValue(undefined)} as unknown as NotificationDispatcher;
        profiles = {findRecipientByProfileId: vi.fn().mockResolvedValue({name: 'เจ้าของ', email: 'owner@example.com'})};
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
        handler = new PlanPurchaseReviewedHandler(dispatcher, profiles, BASE_URL, logger);
    });

    it('Rule M: tells the submitting owner an approval with the plan and the date it is valid until', async () => {
        await handler.handle(approved);

        expect(profiles.findRecipientByProfileId).toHaveBeenCalledWith('owner-1');
        const [message, recipients] = vi.mocked(dispatcher.notify).mock.calls[0];
        expect(recipients).toEqual([{name: 'เจ้าของ', email: 'owner@example.com'}]);
        const text = `${message.title}\n${message.lines.join('\n')}`;
        expect(text).toContain('Basic');
        expect(text).not.toContain('Default'); // ชื่อ tenant เป็น placeholder ไม่ใส่ในอีเมล
        expect(text).toContain('ใช้งานได้ถึงวันที่ 24'); // วันใช้งานถึง (2026-10-24 เวลาไทย)
        expect(text).toContain('2569'); // แสดงเป็น พ.ศ. ตาม locale th-TH
        expect(message.link?.url).toBe('https://app.test/settings/plan');
    });

    it('Rule M: tells the owner a rejection together with the admin reason', async () => {
        await handler.handle(rejected);
        expect(JSON.stringify(vi.mocked(dispatcher.notify).mock.calls)).not.toContain('Default');

        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        const text = `${message.title}\n${message.lines.join('\n')}`;
        expect(text).toContain('ยอดโอนไม่ตรงกับราคาแผน');
        // APP-18 — ใบกลับเป็นรอชำระ ลิงก์ไปใบสั่งซื้อเพื่อแนบสลิปใหม่
        expect(text).toContain('แนบสลิปใหม่ได้ที่ใบสั่งซื้อ');
        expect(message.link?.url).toBe('https://app.test/settings/plan/orders/purchase-1');
    });

    it('uses different titles for approval and rejection', async () => {
        await handler.handle(approved);
        await handler.handle(rejected);
        const titles = vi.mocked(dispatcher.notify).mock.calls.map(([m]) => m.title);
        expect(titles[0]).not.toBe(titles[1]);
    });

    it('sends nothing when the submitting profile can no longer be found', async () => {
        vi.mocked(profiles.findRecipientByProfileId).mockResolvedValueOnce(null);
        await handler.handle(approved);
        expect(dispatcher.notify).not.toHaveBeenCalled();
    });

    it('Rule J: never throws when the recipient lookup fails, and logs it', async () => {
        vi.mocked(profiles.findRecipientByProfileId).mockRejectedValueOnce(new Error('db down'));
        await expect(handler.handle(approved)).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
    });
});
