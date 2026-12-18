export interface TourStep {
    id: string
    page: string
    selector: string
    title: string
    description: string
    placement: "top" | "bottom" | "left" | "right"
}

export const tourSteps: TourStep[] = [
    {
        id: "nav-overview",
        page: "/",
        selector: "nav-sidebar",
        title: "เมนูหลักของระบบ",
        description: "ใช้เมนูด้านซ้ายนี้จัดการห้องพัก บันทึกมิเตอร์ ออกใบแจ้งหนี้ และตั้งค่าต่างๆ ของหอพักคุณ",
        placement: "right",
    },
    {
        id: "dashboard-stats",
        page: "/",
        selector: "dashboard-stats",
        title: "ภาพรวมหอพักของคุณ",
        description: "สรุปสถิติสำคัญ เช่น จำนวนห้องว่าง/ไม่ว่าง และรายได้ ให้เห็นภาพรวมได้ในหน้าเดียว",
        placement: "bottom",
    },
    {
        id: "dashboard-room-status",
        page: "/",
        selector: "dashboard-room-status",
        title: "สถานะห้องพักล่าสุด",
        description: "ตารางนี้แสดงสถานะห้องพักทั้งหมดแบบเรียลไทม์",
        placement: "top",
    },
    {
        id: "rooms-add",
        page: "/rooms",
        selector: "rooms-add-button",
        title: "เพิ่มห้องพักใหม่",
        description: "กดปุ่มนี้เพื่อเพิ่มห้องพักใหม่เข้าระบบได้ทันที",
        placement: "left",
    },
    {
        id: "rooms-stats",
        page: "/rooms",
        selector: "rooms-stats",
        title: "จัดการห้องพักทั้งหมด",
        description: "ดูสถานะห้องพักทั้งหมด กรองและค้นหาห้องได้จากหน้านี้",
        placement: "bottom",
    },
    {
        id: "billing-header",
        page: "/billing",
        selector: "billing-header",
        title: "สร้างรอบบิล",
        description: "เลือกห้องที่ต้องการออกใบแจ้งหนี้ แล้วสร้าง Invoice ให้ผู้เช่าได้จากหน้านี้",
        placement: "bottom",
    },
    {
        id: "meter-header",
        page: "/meter-record",
        selector: "meter-header",
        title: "บันทึกมิเตอร์",
        description: "กรอกเลขมิเตอร์น้ำและไฟฟ้าของแต่ละห้องก่อนออกบิลทุกรอบ",
        placement: "bottom",
    },
    {
        id: "nav-settings",
        page: "/meter-record",
        selector: "nav-settings",
        title: "ตั้งค่าระบบ",
        description: "ตั้งค่าอัตราค่าน้ำ ค่าไฟ ช่องทางชำระเงิน และรอบบิล ได้ที่เมนูนี้",
        placement: "right",
    },
]
