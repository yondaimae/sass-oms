import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlanPurchaseSubmittedHandler} from './planPurchaseSubmitted.handler';
import {NotificationDispatcher} from '@/server/notification/domain/services/notificationDispatcher.service';
import {IPlatformAdminRecipientRepository} from '@/server/notification/domain/contracts/platformAdminRecipient.repository';
import {IProfileRecipientRepository} from '@/server/notification/domain/contracts/profileRecipient.repository';
import {PlanPurchaseSubmittedEvent} from '@/server/tenant/domain/events/planPurchaseSubmitted.event';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

const BASE_URL = 'https://app.test';
const event = new PlanPurchaseSubmittedEvent('purchase-1', 'tenant-1', 'Default', 'ws-1', ['อาคาร A', 'อาคาร B'], 'Basic', 1500, 'owner-1');

describe('PlanPurchaseSubmittedHandler', () => {
    let dispatcher: NotificationDispatcher;
    let admins: IPlatformAdminRecipientRepository;
    let profiles: IProfileRecipientRepository;
    let logger: ILogger;
    let handler: PlanPurchaseSubmittedHandler;

    beforeEach(() => {
        dispatcher = {notify: vi.fn().mockResolvedValue(undefined)} as unknown as NotificationDispatcher;
        admins = {listPlatformAdminRecipients: vi.fn().mockResolvedValue([{name: 'Admin', email: 'admin@example.com'}])};
        profiles = {findRecipientByProfileId: vi.fn().mockResolvedValue({name: 'สมชาย ใจดี', email: 'somchai@example.com'})};
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
        handler = new PlanPurchaseSubmittedHandler(dispatcher, admins, profiles, BASE_URL, logger);
    });

    it('Rule S: notifies every platform admin with who submitted (name + email), workspaces, plan and amount — never the "Default" tenant name', async () => {
        await handler.handle(event);

        const [message, recipients] = vi.mocked(dispatcher.notify).mock.calls[0];
        expect(recipients).toEqual([{name: 'Admin', email: 'admin@example.com'}]);
        const text = message.lines.join('\n');
        expect(profiles.findRecipientByProfileId).toHaveBeenCalledWith('owner-1');
        expect(text).toContain('สมชาย ใจดี');
        expect(text).toContain('somchai@example.com');
        expect(text).not.toContain('Default');
        expect(text).toContain('อาคาร A');
        expect(text).toContain('อาคาร B');
        expect(text).toContain('Basic');
        expect(text).toContain('1,500');
    });

    it('Rule M: links to the admin review page and never embeds a slip URL', async () => {
        await handler.handle(event);
        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        expect(message.link?.url).toBe('https://app.test/admin/plan-purchases?status=PENDING');
        expect(JSON.stringify(message)).not.toMatch(/token=|signed|platFormSlip/i);
    });

    it('sends nothing when there is no platform admin to tell', async () => {
        vi.mocked(admins.listPlatformAdminRecipients).mockResolvedValueOnce([]);
        await handler.handle(event);
        expect(dispatcher.notify).not.toHaveBeenCalled();
    });

    it('Rule J: never throws when looking up the admins fails, and logs it', async () => {
        vi.mocked(admins.listPlatformAdminRecipients).mockRejectedValueOnce(new Error('db down'));
        await expect(handler.handle(event)).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
    });

    it('Rule J: never throws when the dispatcher itself fails', async () => {
        vi.mocked(dispatcher.notify).mockRejectedValueOnce(new Error('boom'));
        await expect(handler.handle(event)).resolves.toBeUndefined();
    });

    it('Rule S: still notifies the admins (just without the submitter line) when the submitter profile cannot be found', async () => {
        vi.mocked(profiles.findRecipientByProfileId).mockResolvedValueOnce(null);
        await handler.handle(event);
        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        expect(message.lines.join('\n')).toContain('Basic');
        expect(message.lines.join('\n')).not.toContain('ผู้ส่ง');
    });

    it('Rule S: still notifies the admins when the submitter lookup itself fails', async () => {
        vi.mocked(profiles.findRecipientByProfileId).mockRejectedValueOnce(new Error('users down'));
        await handler.handle(event);
        expect(dispatcher.notify).toHaveBeenCalledTimes(1);
    });
});
