// BR-65 — ผู้เช่ามีเวลาจ่าย 10 วันนับจากวันสร้างรอบบิล (ค่าคงที่จนกว่าจะทำ AL-01 ใน docs/backlog/backlog.md)
// ดู docs/fix/billing/due-date-plus-ten-days.md
export const PAYMENT_DUE_DAYS = 10;

// วันตามเวลา server แล้วเก็บเป็นเที่ยงคืน UTC ให้ตรงกับ @db.Date และ startOfToday ของ dashboard
// (Date.UTC จัดการวันล้นเดือน/ปีให้เอง)
export const computeDueDate = (createdAt: Date): Date =>
    new Date(Date.UTC(createdAt.getFullYear(), createdAt.getMonth(), createdAt.getDate() + PAYMENT_DUE_DAYS));
