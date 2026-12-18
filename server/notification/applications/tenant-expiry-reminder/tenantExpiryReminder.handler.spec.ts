import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantExpiryReminderHandler} from './tenantExpiryReminder.handler';
import {NotificationDispatcher} from '@/server/notification/domain/services/notificationDispatcher.service';
import {ITenantOwnerRecipientRepository} from '@/server/notification/domain/contracts/tenantOwnerRecipient.repository';
import {TenantExpiryReminderDueEvent} from '@/server/tenant/domain/events/tenantExpiryReminderDue.event';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

// B5 — docs/feature/tenant/plan-expiry-reminder-email.md
const BASE_URL = 'https://app.test';
const END = new Date('2026-10-24T05:00:00.000Z'); // 24 ต.ค. 2569 เวลาไทย
const owners = [{name: 'เจ้าของ', email: 'owner@example.com'}, {name: 'หุ้นส่วน', email: 'partner@example.com'}];

describe('TenantExpiryReminderHandler', () => {
    let dispatcher: NotificationDispatcher;
    let recipients: ITenantOwnerRecipientRepository;
    let logger: ILogger;
    let handler: TenantExpiryReminderHandler;

    const textOf = () => {
        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        return {message, text: `${message.title}\n${message.lines.join('\n')}`};
    };

    beforeEach(() => {
        dispatcher = {notify: vi.fn().mockResolvedValue(undefined)} as unknown as NotificationDispatcher;
        recipients = {listOwnerRecipientsByTenantId: vi.fn().mockResolvedValue(owners)};
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
        handler = new TenantExpiryReminderHandler(dispatcher, recipients, BASE_URL, logger);
    });

    it('Rule I: emails every owner of the tenant in one notification', async () => {
        await handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'FreeTrial', 'ENDING_SOON', END, 2, true));
        expect(recipients.listOwnerRecipientsByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(dispatcher.notify).toHaveBeenCalledTimes(1);
        expect(vi.mocked(dispatcher.notify).mock.calls[0][1]).toEqual(owners);
    });

    it('Rule J: tells a trial owner how many days are left and links to the plan page', async () => {
        await handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'FreeTrial', 'ENDING_SOON', END, 2, true));
        const {message, text} = textOf();
        expect(text).toContain('ทดลองใช้งาน');
        expect(text).toContain('อีก 2 วัน');
        expect(text).toContain('24');
        expect(text).toContain('2569');
        expect(message.link?.url).toBe('https://app.test/settings/plan');
    });

    it('Rule J: tells a paid owner which plan ends soon', async () => {
        await handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'Basic', 'ENDING_SOON', END, 3, false));
        const {text} = textOf();
        expect(text).toContain('แผน Basic');
        expect(text).toContain('อีก 3 วัน');
        expect(text).not.toContain('ทดลองใช้งาน');
    });

    it('Rule J: tells a trial owner the trial has ended and their data is kept', async () => {
        await handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'FreeTrial', 'ENDED', END, 0, true));
        const {text} = textOf();
        expect(text).toContain('สิ้นสุดแล้ว');
        expect(text).toContain('ข้อมูล');
    });

    it('Rule J: tells a paid owner how many grace days are left before editing is locked', async () => {
        await handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'Basic', 'ENDED', END, 2, false));
        const {text} = textOf();
        expect(text).toContain('แผน Basic');
        expect(text).toContain('ภายใน 2 วัน');
    });

    it('Rule K: does not send or throw when the tenant has no owner', async () => {
        vi.mocked(recipients.listOwnerRecipientsByTenantId).mockResolvedValueOnce([]);
        await expect(handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'Basic', 'ENDED', END, 2, false))).resolves.toBeUndefined();
        expect(dispatcher.notify).not.toHaveBeenCalled();
    });

    it('Rule K: does not throw when sending fails, and logs no email address', async () => {
        vi.mocked(dispatcher.notify).mockRejectedValueOnce(new Error('smtp down'));
        await expect(handler.handle(new TenantExpiryReminderDueEvent('tenant-1', 'Basic', 'ENDED', END, 2, false))).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
        expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('owner@example.com');
    });
});
