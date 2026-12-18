import {NotificationRecipient} from "@/server/notification/domain/notification";

// contract ฝั่ง notification — implement โดย PlatformAdminPublicService ของ platformAdmin domain
export interface IPlatformAdminRecipientRepository {
    listPlatformAdminRecipients(): Promise<NotificationRecipient[]>;
}
