import {IEventHandler} from "@/server/share/events/domain/eventHandler.interface";
import {TenantExpiryReminderDueEvent} from "@/server/tenant/domain/events/tenantExpiryReminderDue.event";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {ITenantOwnerRecipientRepository} from "@/server/notification/domain/contracts/tenantOwnerRecipient.repository";
import {NotificationMessage} from "@/server/notification/domain/notification";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

const formatThaiDate = (date: Date): string =>
    date.toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok'});

// เตือน OWNER ทุกคนของ tenant ว่าช่วงทดลองใช้/แผนใกล้หมดหรือหมดแล้ว (B5) — best-effort: ไม่ throw (job จองแถวกันซ้ำไปแล้ว
// อีเมลหาย 1 ฉบับยังมี banner ในแอปชดเชย) ดู docs/feature/tenant/plan-expiry-reminder-email.md
export class TenantExpiryReminderHandler implements IEventHandler<TenantExpiryReminderDueEvent> {
    constructor(
        private readonly dispatcher: NotificationDispatcher,
        private readonly ownerRecipients: ITenantOwnerRecipientRepository,
        private readonly baseUrl: string,
        private readonly logger: ILogger,
    ) {
    }

    async handle(event: TenantExpiryReminderDueEvent): Promise<void> {
        try {
            const recipients = await this.ownerRecipients.listOwnerRecipientsByTenantId(event.tenantId);
            if (recipients.length === 0) return;
            await this.dispatcher.notify(this.buildMessage(event), recipients);
        } catch (error: unknown) {
            logError(this.logger, 'Tenant expiry reminder notification failed', {
                action: 'TenantExpiryReminderHandler.handle',
                error,
                replay: {input: {tenantId: event.tenantId, stage: event.stage}, domain: ErrorDomain.NOTIFICATION},
            });
        }
    }

    private buildMessage(event: TenantExpiryReminderDueEvent): NotificationMessage {
        const date = formatThaiDate(event.periodEnd);
        const link = {label: event.isTrial ? 'เลือกแผนการใช้งาน' : 'ต่ออายุแผน', url: `${this.baseUrl}/settings/plan`};
        if (event.stage === 'ENDING_SOON') {
            return event.isTrial
                ? {
                    title: 'ช่วงทดลองใช้งานใกล้สิ้นสุด',
                    lines: [`ช่วงทดลองใช้งานจะสิ้นสุดในอีก ${event.daysLeft} วัน (วันที่ ${date})`, 'เลือกแผนเพื่อใช้งานต่อได้ทันที ข้อมูลทั้งหมดยังอยู่ครบ'],
                    link,
                }
                : {
                    title: 'แผนการใช้งานใกล้ครบกำหนด',
                    lines: [`แผน ${event.planName} จะครบกำหนดในอีก ${event.daysLeft} วัน (วันที่ ${date})`, 'ต่ออายุแผนเพื่อใช้งานได้ต่อเนื่อง'],
                    link,
                };
        }
        return event.isTrial
            ? {
                title: 'ช่วงทดลองใช้งานสิ้นสุดแล้ว',
                lines: [`ช่วงทดลองใช้งานสิ้นสุดแล้วเมื่อวันที่ ${date}`, 'ข้อมูลทั้งหมดยังอยู่ครบ — เลือกแผนเพื่อกลับมาแก้ไขข้อมูลได้อีกครั้ง'],
                link,
            }
            : {
                title: 'แผนการใช้งานครบกำหนดแล้ว',
                lines: [`แผน ${event.planName} ครบกำหนดแล้วเมื่อวันที่ ${date}`, `ต่ออายุภายใน ${event.daysLeft} วัน ก่อนระบบจะปิดการแก้ไขข้อมูล`],
                link,
            };
    }
}
