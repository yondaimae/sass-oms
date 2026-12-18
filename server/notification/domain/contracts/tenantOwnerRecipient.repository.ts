import {NotificationRecipient} from "@/server/notification/domain/notification";

// contract ฝั่ง notification — OWNER ทุกคนของ tenant (อีเมลเตือนหมดอายุ B5) — implement โดย ProfilePublicService ของ users domain
export interface ITenantOwnerRecipientRepository {
    listOwnerRecipientsByTenantId(tenantId: string): Promise<NotificationRecipient[]>;
}
