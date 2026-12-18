import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {envDto} from "@/server/share/dto/env.dto";
import {NodemailerRepository} from "@/server/share/email/infrastructure/repository/nodemailer.repository";
import {getEmailTemplateHTML} from "@/server/share/email/email.helper";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {EmailNotificationChannel} from "@/server/notification/infrastructure/channels/emailNotification.channel";
import {PlanPurchaseSubmittedHandler} from "@/server/notification/applications/plan-purchase-submitted/planPurchaseSubmitted.handler";
import {PlanPurchaseReviewedHandler} from "@/server/notification/applications/plan-purchase-reviewed/planPurchaseReviewed.handler";
import {TenantExpiryReminderHandler} from "@/server/notification/applications/tenant-expiry-reminder/tenantExpiryReminder.handler";
import {ErrorDigestHandler} from "@/server/notification/applications/error-digest/errorDigest.handler";
import {MemberAddedHandler} from "@/server/notification/applications/member-added/memberAdded.handler";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";
import {platformAdminPublicService} from "@/server/platformAdmin/di/platformAdminPublic.container";
import {profilePublicService} from "@/server/users/di/profilePublic.container";

// composition root ของ notification — เพิ่มช่องทางใหม่ (เช่น LINE) = สร้าง INotificationChannel แล้วใส่เข้า array `channels`
// ด้านล่าง handler/event/business logic ไม่ต้องแก้ (ดู docs/feature/tenant/plan-purchase-admin-confirmation.md)
const createDispatcher = (logger: WinstonLogger) => {
    const channels = [
        new EmailNotificationChannel(
            new NodemailerRepository(),
            getEmailTemplateHTML,
            {name: envDto.EMAIL_ORG, email: envDto.EMAIL_USER},
        ),
    ];
    return new NotificationDispatcher(channels, logger);
};

export const planPurchaseNotificationHandlers = () => {
    const logger = new WinstonLogger();
    const dispatcher = createDispatcher(logger);

    const planPurchaseSubmittedHandler = new PlanPurchaseSubmittedHandler(
        dispatcher, platformAdminPublicService(), profilePublicService(), envDto.NEXT_PUBLIC_BASE_URL, logger,
    );
    const planPurchaseReviewedHandler = new PlanPurchaseReviewedHandler(
        dispatcher, profilePublicService(), envDto.NEXT_PUBLIC_BASE_URL, logger,
    );
    return {planPurchaseSubmittedHandler, planPurchaseReviewedHandler};
};

// อีเมลเตือนหมดอายุ (B5) — job ของ tenant เป็นคนผูกกับ event bus ดู docs/feature/tenant/plan-expiry-reminder-email.md
export const tenantExpiryReminderNotificationHandlers = () => {
    const logger = new WinstonLogger();
    const tenantExpiryReminderHandler = new TenantExpiryReminderHandler(
        createDispatcher(logger), profilePublicService(), envDto.NEXT_PUBLIC_BASE_URL, logger,
    );
    return {tenantExpiryReminderHandler};
};

// อีเมลสรุป error ประจำวันถึง platform admin — job ของ logger เป็นคนผูกกับ event bus ดู docs/feature/logger/error-digest-email.md
export const errorDigestNotificationHandlers = () => {
    const logger = new WinstonLogger();
    const errorDigestHandler = new ErrorDigestHandler(createDispatcher(logger), platformAdminPublicService(), logger);
    return {errorDigestHandler};
};

// อีเมลแจ้งคนที่มีบัญชีอยู่แล้วว่าถูกเพิ่มเข้าหอพัก — users (เจ้าของ event) เป็นคนผูกกับ event bus
// ดู docs/fix/users/add-member-from-other-tenant.md
export const memberNotificationHandlers = () => {
    const logger = new WinstonLogger();
    const memberAddedHandler = new MemberAddedHandler(
        createDispatcher(logger), profilePublicService(), workSpacePublicService(), envDto.NEXT_PUBLIC_BASE_URL, logger,
    );
    return {memberAddedHandler};
};
