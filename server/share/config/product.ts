// ค่าที่ต่างกันต่อ product (ไม่ใช่ env — ทุก environment ของ Bakery ใช้ค่าเดียวกัน) — ตัดสินที่นี่ที่เดียว ไม่ hardcode กระจาย
// (บทเรียน S2a ข้อ 4) · Bakery รุ่นแรกเป็นร้านเดียว: ปิดการสมัคร/ซ่อนส่วน platform จากร้าน แต่โค้ด platform คงไว้ทั้งหมด
// เผื่อขายต่อเป็น SaaS — เปิดกลับ = เปลี่ยนค่าที่นี่ (signup ต้องทบทวน TRIAL_DAYS ด้วย)
// ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md ข้อ B · ไฟล์นี้ถูก import จาก Client Component — ห้ามใส่ secret/server-only
export const PRODUCT = {
    name: "Bakery",
    // ร้านเดียว — พนักงานเข้าทางคำเชิญจากหน้าเจ้าหน้าที่ (/users)
    signupEnabled: false,
    // ลิงก์/การ์ด/แถบแจ้งเตือนแผนราคา (หน้า /settings/plan/** ยังเข้าทาง URL ได้)
    showPlanUi: false,
    // ลิงก์ "จัดการพื้นที่ทำงาน" และเมนู /workspaces
    showWorkspaceSwitcher: false,
    // "คู่มือการใช้งาน" (/help ยังเป็นคู่มือของหอ)
    showHelp: false,
} as const
