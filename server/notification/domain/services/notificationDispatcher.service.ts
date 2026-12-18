import {INotificationChannel} from "@/server/notification/domain/channels/notificationChannel";
import {NotificationMessage, NotificationRecipient} from "@/server/notification/domain/notification";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class NotificationDispatcher {
    constructor(
        private readonly channels: INotificationChannel[],
        private readonly logger: ILogger,
    ) {
    }

    // ส่งทุก recipient ผ่านทุก channel ที่ไปถึงได้ — **ไม่ throw เด็ดขาด**: การแจ้งเตือนเป็น side-effect หลัง business action
    // commit แล้ว ส่งไม่สำเร็จต้องไม่ทำให้ action ล้ม (log ไว้เท่านั้น และไม่ log ที่อยู่ผู้รับ — เป็น PII)
    async notify(message: NotificationMessage, recipients: NotificationRecipient[]): Promise<void> {
        for (const recipient of recipients) {
            for (const channel of this.channels) {
                if (!channel.canReach(recipient)) continue;
                try {
                    await channel.send(message, recipient);
                } catch (error: unknown) {
                    logError(this.logger, 'Notification delivery failed', {
                        action: 'NotificationDispatcher.notify',
                        error,
                        replay: {input: {channel: channel.name, title: message.title}, domain: ErrorDomain.NOTIFICATION},
                    });
                }
            }
        }
    }
}
