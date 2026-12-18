import {NotificationRecipient} from "@/server/notification/domain/notification";

// contract ฝั่ง notification — implement โดย ProfilePublicService ของ users domain
export interface IProfileRecipientRepository {
    findRecipientByProfileId(profileId: string): Promise<NotificationRecipient | null>;
}
