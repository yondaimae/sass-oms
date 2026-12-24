// B5/B7 — แสดงวันตามปฏิทิน ("YYYY-MM-DD") เป็นภาษาไทย
// ใช้ค่าคงที่ + getter UTC ล้วน: ห้ามพึ่งข้อมูลภาษาของ ICU เพราะ Node (server) กับ browser ให้ข้อความต่างกัน ("พ." vs "พุธ") → hydration mismatch
const SHORT_WEEKDAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."] as const
const LONG_WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"] as const
const SHORT_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."] as const
const LONG_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"] as const

const parts = (iso: string) => {
    const [year, month, day] = iso.split("-").map(Number)
    return {year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay()}
}
const buddhistYear = (year: number) => year + 543

// "2026-12-24" → "วันพฤหัสบดีที่ 24 ธันวาคม 2569"
export const longDate = (iso: string) => {
    const {year, month, day, weekday} = parts(iso)
    return `วัน${LONG_WEEKDAYS[weekday]}ที่ ${day} ${LONG_MONTHS[month - 1]} ${buddhistYear(year)}`
}

// "2026-12-24" → "พฤ."
export const shortWeekday = (iso: string) => SHORT_WEEKDAYS[parts(iso).weekday]

export const dayOfMonth = (iso: string) => parts(iso).day

// B8 — ป้ายช่วงของผลคำนวณ: วันเดียว "24 ธ.ค. 2569" (ไม่ใช่ "24–24 ธ.ค.") · หลายวัน = rangeLabel
export const periodLabel = (fromIso: string, toIso: string) => {
    if (fromIso !== toIso) return rangeLabel(fromIso, toIso)
    const {year, month, day} = parts(fromIso)
    return `${day} ${SHORT_MONTHS[month - 1]} ${buddhistYear(year)}`
}

// ช่วงวันที่: "23–29 ธ.ค. 2569" · ข้ามเดือน/ข้ามปี "28 ธ.ค. – 3 ม.ค. 2570" (ปีท้ายสุดปีเดียว)
export const rangeLabel = (fromIso: string, toIso: string) => {
    const from = parts(fromIso)
    const to = parts(toIso)
    const end = `${SHORT_MONTHS[to.month - 1]} ${buddhistYear(to.year)}`
    if (from.year === to.year && from.month === to.month) return `${from.day}–${to.day} ${end}`
    return `${from.day} ${SHORT_MONTHS[from.month - 1]} – ${to.day} ${end}`
}
