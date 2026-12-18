import {DomainEvent} from "@/server/share/events/domain/domainEvent";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";

// publish หลังธุรกรรมของผู้เรียก commit ไปแล้ว — InMemoryEventBus await handler ทีละตัวและปล่อย error ทะลุกลับมา
// ผู้เรียกจึงต้องไม่ล้มเพราะ side-effect (เช่น ส่ง email) พัง เพราะข้อมูลถูกบันทึกไปแล้ว (ดู CLAUDE.md หัวข้อ Domain Events)
export async function publishSafely(eventBus: IEventBus, event: DomainEvent): Promise<void> {
    try {
        await eventBus.publish(event);
    } catch (error) {
        console.error(`[domain-event] handler failed for ${event.eventName}`, error);
    }
}
