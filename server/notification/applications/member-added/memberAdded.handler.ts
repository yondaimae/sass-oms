import {IEventHandler} from "@/server/share/events/domain/eventHandler.interface";
import {MemberAddedToWorkspaceEvent} from "@/server/users/domain/events/memberAddedToWorkspace.event";
import {NotificationDispatcher} from "@/server/notification/domain/services/notificationDispatcher.service";
import {IProfileRecipientRepository} from "@/server/notification/domain/contracts/profileRecipient.repository";
import {IWorkSpaceNameRepository} from "@/server/notification/domain/contracts/workSpaceName.repository";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// ชื่อบทบาทเดียวกับหน้า /users
const ROLE_LABEL: Record<string, string> = {OWNER: 'เจ้าของ', OPERATOR: 'ผู้ดูแล', USER: 'พนักงาน'};

// แจ้งคนที่มีบัญชีอยู่แล้วว่าถูกเพิ่มเข้าหอพัก (จาก tenant อื่น หรือ re-add) — best-effort: ไม่ throw, การเพิ่มสำเร็จไปแล้ว
// ดู docs/fix/users/add-member-from-other-tenant.md
export class MemberAddedHandler implements IEventHandler<MemberAddedToWorkspaceEvent> {
    constructor(
        private readonly dispatcher: NotificationDispatcher,
        private readonly profileRecipients: IProfileRecipientRepository,
        private readonly workSpaceNames: IWorkSpaceNameRepository,
        private readonly baseUrl: string,
        private readonly logger: ILogger,
    ) {
    }

    async handle(event: MemberAddedToWorkspaceEvent): Promise<void> {
        try {
            const recipient = await this.profileRecipients.findRecipientByProfileId(event.profileId);
            if (!recipient) return;
            const [workSpaceName, addedBy] = await Promise.all([
                this.workSpaceNames.findNameById(event.workSpaceId),
                event.addedByProfileId ? this.profileRecipients.findRecipientByProfileId(event.addedByProfileId) : Promise.resolve(null),
            ]);
            const dorm = workSpaceName ?? 'หอพัก';
            const role = ROLE_LABEL[event.roleId] ?? event.roleId;
            await this.dispatcher.notify({
                title: `คุณถูกเพิ่มเข้าหอพัก ${dorm}`,
                lines: [
                    addedBy?.name
                        ? `${addedBy.name} เพิ่มคุณเป็น${role}ของหอพัก ${dorm}`
                        : `คุณถูกเพิ่มเป็น${role}ของหอพัก ${dorm}`,
                    'เข้าสู่ระบบด้วยบัญชีเดิมของคุณ แล้วเลือกหอพักนี้ที่หน้าพื้นที่ทำงาน',
                ],
                link: {label: 'ไปที่หน้าพื้นที่ทำงาน', url: `${this.baseUrl}/workspaces`},
            }, [recipient]);
        } catch (error: unknown) {
            logError(this.logger, 'Member added notification failed', {
                action: 'MemberAddedHandler.handle',
                error,
                replay: {input: {profileId: event.profileId, workSpaceId: event.workSpaceId}, domain: ErrorDomain.NOTIFICATION},
            });
        }
    }
}
