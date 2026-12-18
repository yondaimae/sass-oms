// ข้อความแจ้งเตือนแบบไม่ผูกช่องทาง (channel-agnostic) — ไม่มี HTML; แต่ละ channel แปลงเป็นรูปแบบของตัวเอง
// (email → HTML, LINE → ข้อความ/Flex ในอนาคต)
export interface NotificationMessage {
    title: string;
    lines: string[];
    link?: { label: string; url: string };
}

// ผู้รับ — ใส่ช่องทางติดต่อเท่าที่มี; แต่ละ channel ดูว่า canReach ได้หรือไม่
export interface NotificationRecipient {
    name?: string;
    email?: string;
    lineUserId?: string; // เผื่อช่องทาง LINE — ยังไม่มีแหล่งข้อมูลจริงในระบบ (ดู docs/feature/tenant/plan-purchase-admin-confirmation.md)
}
