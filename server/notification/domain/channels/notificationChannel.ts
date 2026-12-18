import {NotificationMessage, NotificationRecipient} from "@/server/notification/domain/notification";

// ช่องทางส่งแจ้งเตือน 1 ช่องทาง — เพิ่มช่องทางใหม่ (เช่น LINE) = สร้าง class ที่ implement interface นี้ แล้วเพิ่มเข้า array
// ที่ composition root (notification.container.ts) โดยไม่ต้องแก้ handler/event/business logic
export interface INotificationChannel {
    readonly name: string;

    canReach(recipient: NotificationRecipient): boolean;

    send(message: NotificationMessage, recipient: NotificationRecipient): Promise<void>;
}
