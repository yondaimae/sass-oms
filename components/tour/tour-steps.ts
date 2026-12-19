export interface TourStep {
    id: string
    page: string
    selector: string
    title: string
    description: string
    placement: "top" | "bottom" | "left" | "right"
}

// S2a — ขั้นเดิมทุกขั้นชี้หน้าของหอ (/, /rooms, /billing, /meter-record) ที่ถูกลบแล้ว และ "/" redirect ไป /settings —
// ถ้าเหลือขั้นไหนไว้ tour-provider จะ router.push วนไม่จบ จึงปิด tour ไว้ (ไม่มี step) จนกว่าจะมีแท็บออเดอร์ B4–B6
// (การตัดสินข้อ 3 ของเจ้าของ docs/feature/bakery/S2a-remove-dorm-business-code.md)
export const tourSteps: TourStep[] = []
