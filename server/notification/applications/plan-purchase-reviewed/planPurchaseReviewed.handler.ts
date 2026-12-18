import {IEventHandler} from "@/server/share/events/domain/eventHandler.interface";
import {PlanPurchaseReviewedEvent} from "@/server/tenant/domain/events/planPurchaseReviewed.event";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {IProfileRecipientRepository} from "@/server/notification/domain/contracts/profileRecipient.repository";
import {NotificationMessage} from "@/server/notification/domain/notification";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

const formatThaiDate = (date: Date): string =>
    date.toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok'});

// แจ้ง owner ผู้ส่งสลิปว่าถูก approve/reject
export class PlanPurchaseReviewedHandler implements IEventHandler<PlanPurchaseReviewedEvent> {
    constructor(
        private readonly dispatcher: NotificationDispatcher,
        private readonly profileRecipients: IProfileRecipientRepository,
        private readonly baseUrl: string,
        private readonly logger: ILogger,
    ) {
    }

    async handle(event: PlanPurchaseReviewedEvent): Promise<void> {
        try {
            const recipient = await this.profileRecipients.findRecipientByProfileId(event.submitterProfileId);
            if (!recipient) return;
            await this.dispatcher.notify(this.buildMessage(event), [recipient]);
        } catch (error: unknown) {
            logError(this.logger, 'Plan purchase reviewed notification failed', {
                action: 'PlanPurchaseReviewedHandler.handle',
                error,
                replay: {input: {purchaseId: event.purchaseId, decision: event.decision}, domain: ErrorDomain.NOTIFICATION},
            });
        }
    }

    private buildMessage(event: PlanPurchaseReviewedEvent): NotificationMessage {
        const link = {label: 'ดูแผนการใช้งาน', url: `${this.baseUrl}/settings/plan`};
        if (event.decision === 'APPROVED') {
            return {
                title: 'อนุมัติการซื้อแผนแล้ว',
                lines: [
                    `แผน ${event.planName} พร้อมใช้งานแล้ว`,
                    ...(event.currentPeriodEnd ? [`ใช้งานได้ถึงวันที่ ${formatThaiDate(event.currentPeriodEnd)}`] : []),
                ],
                link,
            };
        }
        // APP-18: ใบกลับเป็น "รอชำระ" — ลิงก์ตรงไปที่ใบสั่งซื้อเพื่อแนบสลิปใหม่
        return {
            title: 'ไม่อนุมัติสลิปการซื้อแผน',
            lines: [
                `สลิปของใบสั่งซื้อแผน ${event.planName} ไม่ได้รับการอนุมัติ`,
                `เหตุผล: ${event.rejectReason ?? '-'}`,
                'แนบสลิปใหม่ได้ที่ใบสั่งซื้อ',
            ],
            link: {label: 'ดูใบสั่งซื้อ', url: `${this.baseUrl}/settings/plan/orders/${event.purchaseId}`},
        };
    }
}
