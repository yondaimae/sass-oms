import {describe, it, expect, vi} from 'vitest';

const subscribe = vi.fn();
const handler = {handle: vi.fn()};
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/share/events/eventBus.factory', () => ({createEventBus: () => ({subscribe, publish: vi.fn(), unsubscribe: vi.fn()})}));
vi.mock('@/server/notification/di/notificationHandlers.container', () => ({
    tenantExpiryReminderNotificationHandlers: () => ({tenantExpiryReminderHandler: handler}),
}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: vi.fn()}));

import {tenantExpiryReminderContainer} from './tenantExpiryReminder.container';
import {TENANT_EXPIRY_REMINDER_DUE_EVENT} from '@/server/tenant/domain/events/tenantExpiryReminderDue.event';
import {TenantExpiryReminderRunUseCase} from '@/server/tenant/applications/tenant-expiry-reminder-run/tenantExpiryReminderRun.usecase';

// B5 — docs/feature/tenant/plan-expiry-reminder-email.md
describe('tenantExpiryReminderContainer', () => {
    it('subscribes the notification handler to the expiry reminder event', () => {
        const {tenantExpiryReminderRunUseCase} = tenantExpiryReminderContainer();
        expect(subscribe).toHaveBeenCalledWith(TENANT_EXPIRY_REMINDER_DUE_EVENT, handler);
        expect(tenantExpiryReminderRunUseCase).toBeInstanceOf(TenantExpiryReminderRunUseCase);
    });
});
