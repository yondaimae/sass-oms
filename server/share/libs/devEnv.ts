// ใช้เฉพาะ bypass lock ที่อิงจาก BillingCycle (Adjustment/SpecialCharge editable guard,
// BillingConfig.cutoffDay safety lock) เพื่อให้ทดสอบ flow ต่างๆ ได้สะดวกใน local dev โดยไม่ต้องพึ่ง
// ข้อมูลจริงที่ตรงเงื่อนไข lock — ต้องไม่ใช้ bypass นี้กับ business rule อื่น (เช่น invoice PAID lock)
// เพราะ NODE_ENV=production เสมอบน environment จริง จึงไม่มีผลกับ production
export function isBillingCycleLockBypassed(): boolean {
    return process.env.NODE_ENV === 'development';
}
