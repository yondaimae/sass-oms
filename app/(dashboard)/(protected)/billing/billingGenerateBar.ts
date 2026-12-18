// การ์ดปุ่ม "สร้าง Invoice" โชว์ตามว่า "ยังมีห้องที่ยังไม่ได้ออกบิลเหลืออยู่ไหม" เท่านั้น ไม่ขึ้นกับ
// BillingCycle.status อีกต่อไป — backend (InvoiceBatchCreateOrchestrator) รองรับการเพิ่ม invoice ห้องที่ตกหล่น
// เข้า cycle เดิมได้แม้ cycle จะ publish/mark paid ไปแล้ว (lock อยู่ที่ invoice ต่อห้องผ่าน eligibleRoomIds
// filter ไม่ใช่ที่ cycle lifecycle) ดู docs/feature/billing/allow-missed-room-invoice-after-publish.md
export function shouldShowGenerateBar(eligibleRoomCount: number): boolean {
    return eligibleRoomCount > 0;
}
