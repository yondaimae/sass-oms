import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {createEventBus} from "@/server/share/events/eventBus.factory";
import {tenantExpiryReminderNotificationHandlers} from "@/server/notification/di/notificationHandlers.container";
import {TENANT_EXPIRY_REMINDER_DUE_EVENT} from "@/server/tenant/domain/events/tenantExpiryReminderDue.event";
import {TenantExpiryReminderPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenantExpiryReminder.prisma.repository";
import {TenantExpiryReminderRunOrchestrator} from "@/server/tenant/applications/tenant-expiry-reminder-run/tenantExpiryReminderRun.orchestrator";
import {TenantExpiryReminderRunUseCase} from "@/server/tenant/applications/tenant-expiry-reminder-run/tenantExpiryReminderRun.usecase";

// job รายวันเตือนหมดอายุ (B5) — tenant เป็นเจ้าของ event จึงผูก handler ของ notification ที่นี่ ดู
// docs/feature/tenant/plan-expiry-reminder-email.md
export const tenantExpiryReminderContainer = () => {
    const logger = new WinstonLogger();
    const eventBus = createEventBus();
    const {tenantExpiryReminderHandler} = tenantExpiryReminderNotificationHandlers();
    eventBus.subscribe(TENANT_EXPIRY_REMINDER_DUE_EVENT, tenantExpiryReminderHandler);

    const orchestrator = new TenantExpiryReminderRunOrchestrator(new TenantExpiryReminderPrismaRepository(prisma), eventBus);
    const tenantExpiryReminderRunUseCase = new TenantExpiryReminderRunUseCase(orchestrator, logger);
    return {tenantExpiryReminderRunUseCase};
};
