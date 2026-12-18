import {IEventHandler} from "@/server/share/events/domain/eventHandler.interface";
import {PlanPurchaseSubmittedEvent} from "@/server/tenant/domain/events/planPurchaseSubmitted.event";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {IPlatformAdminRecipientRepository} from "@/server/notification/domain/contracts/platformAdminRecipient.repository";
import {IProfileRecipientRepository} from "@/server/notification/domain/contracts/profileRecipient.repository";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// แจ้ง platform admin ทุกคนว่ามีรายการซื้อแผนรอตรวจสอบ
export class PlanPurchaseSubmittedHandler implements IEventHandler<PlanPurchaseSubmittedEvent> {
    constructor(
        private readonly dispatcher: NotificationDispatcher,
        private readonly adminRecipients: IPlatformAdminRecipientRepository,
        private readonly profileRecipients: IProfileRecipientRepository,
        private readonly baseUrl: string,
        private readonly logger: ILogger,
    ) {
    }

    async handle(event: PlanPurchaseSubmittedEvent): Promise<void> {
        // ห้าม throw: InMemoryEventBus ปล่อย error ทะลุกลับไปที่ผู้ publish ซึ่ง commit ข้อมูลไปแล้ว
        try {
            const recipients = await this.adminRecipients.listPlatformAdminRecipients();
            if (recipients.length === 0) return;
            const submitter = await this.findSubmitter(event.submitterProfileId);
            await this.dispatcher.notify({
                title: 'มีรายการซื้อแผนรอตรวจสอบ',
                lines: [
                    // ไม่ใส่ชื่อ tenant — เป็น placeholder 'Default' เสมอ ระบุตัวลูกค้าด้วยชื่อ+อีเมลคนส่งแทน
                    ...(submitter ? [`ผู้ส่ง: ${submitter.name ?? '-'} (${submitter.email ?? '-'})`] : []),
                    ...(event.workSpaceNames.length > 0 ? [`Workspace: ${event.workSpaceNames.join(', ')}`] : []),
                    `แผนที่ซื้อ: ${event.planName}`,
                    `ยอดชำระ: ${event.amount.toLocaleString('th-TH')} บาท`,
                ],
                // ไม่ใส่ลิงก์สลิป — ต้อง login เข้าหน้า admin เพื่อดูสลิปเท่านั้น
                link: {label: 'ตรวจสอบรายการ', url: `${this.baseUrl}/admin/plan-purchases?status=PENDING`},
            }, recipients);
        } catch (error: unknown) {
            logError(this.logger, 'Plan purchase submitted notification failed', {
                action: 'PlanPurchaseSubmittedHandler.handle',
                error,
                replay: {input: {purchaseId: event.purchaseId}, domain: ErrorDomain.NOTIFICATION},
            });
        }
    }

    // ข้อมูลเสริม — หาไม่เจอ/ล้มเหลวก็ยังแจ้ง admin ได้ (แค่ไม่มีบรรทัดผู้ส่ง)
    private async findSubmitter(profileId: string) {
        try {
            return await this.profileRecipients.findRecipientByProfileId(profileId);
        } catch {
            return null;
        }
    }
}
