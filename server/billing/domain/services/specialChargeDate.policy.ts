// วันที่ของค่าใช้จ่ายพิเศษที่ระบบสร้างให้รอบหนึ่งเอง (ยกยอดจากงวดก่อน, เพิ่มผ่าน Edit Invoice) — generation อ่านค่าใช้จ่ายพิเศษตามเดือนปฏิทิน
// ของรอบ (calendarMonthPeriod) จึงต้องลงวันที่ในเดือนนั้น ไม่ใช่วันเริ่มรอบ (26 ก.ย. ของรอบ ต.ค. เมื่อตัดรอบวันที่ 25 = ลบบิลร่างแล้วสร้างใหม่ ยอดหาย)
// เที่ยงวัน UTC ของวันที่ 1 = วันที่ 1 ทั้งบน server (UTC) และเวลาไทย และยังอยู่ในช่วง [startDate, endDate) ของรอบที่ใช้ล็อก
// ดู docs/fix/billing/special-charge-cycle-date.md
export const specialChargeDateOfCycle = (cycleMonth: number, cycleYear: number): Date =>
    new Date(Date.UTC(cycleYear, cycleMonth - 1, 1, 12));
