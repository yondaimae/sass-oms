import {IEventHandler} from "@/server/share/events/domain/eventHandler.interface";
import {ErrorDigestReadyEvent} from "@/server/logger/domain/events/errorDigestReady.event";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {IPlatformAdminRecipientRepository} from "@/server/notification/domain/contracts/platformAdminRecipient.repository";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

const MESSAGE_MAX_LENGTH = 200;

const formatThaiDateTime = (date: Date): string =>
    date.toLocaleString('th-TH', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok'});

// ข้อความ error บรรทัดแรกเท่านั้น ตัดไม่เกิน 200 ตัว — ไม่มี stack (อีเมลไม่ใช่ที่เก็บรายละเอียด ตามต่อด้วย traceId)
const shortMessage = (message: string): string => {
    const firstLine = message.split('\n')[0];
    return firstLine.length > MESSAGE_MAX_LENGTH ? `${firstLine.slice(0, MESSAGE_MAX_LENGTH - 1)}…` : firstLine;
};

// อีเมลสรุป error ที่ระบบไม่ได้จัดการประจำวันถึง platform admin — best-effort ไม่ throw ดู docs/feature/logger/error-digest-email.md
export class ErrorDigestHandler implements IEventHandler<ErrorDigestReadyEvent> {
    constructor(
        private readonly dispatcher: NotificationDispatcher,
        private readonly adminRecipients: IPlatformAdminRecipientRepository,
        private readonly logger: ILogger,
    ) {
    }

    async handle(event: ErrorDigestReadyEvent): Promise<void> {
        try {
            const recipients = await this.adminRecipients.listPlatformAdminRecipients();
            if (recipients.length === 0) return;
            const {summary} = event;
            const hidden = summary.groupCount - summary.groups.length;
            await this.dispatcher.notify({
                title: `พบ error ที่ระบบไม่ได้จัดการ ${summary.unexpectedTotal} ครั้ง`,
                lines: [
                    `ช่วง ${formatThaiDateTime(event.since)} – ${formatThaiDateTime(event.until)}`,
                    ...summary.groups.map((group) =>
                        `• ${group.action} ×${group.count} — ${shortMessage(group.message)} (ล่าสุด ${formatThaiDateTime(group.lastSeenAt)}, traceId: ${group.exampleTraceId})`),
                    ...(hidden > 0 ? [`…และอีก ${hidden} กลุ่ม`] : []),
                    `error ที่คาดไว้แล้ว (ผู้ใช้กรอกผิด, แผนหมดอายุ ฯลฯ): ${summary.expectedTotal} ครั้ง`,
                    'ตามรายละเอียดด้วย traceId ในตาราง logger."ErrorLog" หรือ docker compose logs',
                ],
            }, recipients);
        } catch (error: unknown) {
            logError(this.logger, 'Error digest notification failed', {
                action: 'ErrorDigestHandler.handle',
                error,
                replay: {input: {unexpectedTotal: event.summary.unexpectedTotal}, domain: ErrorDomain.NOTIFICATION},
            });
        }
    }
}
