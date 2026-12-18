// Interface นี้อยู่ใน Domain Layer
// ตอนนี้เรา import ITransactionClient จาก Infrastructure เพื่อใช้เป็น type


export interface IUnitOfWork {
    // เมธอดสำหรับรันฟังก์ชันใน Transaction โดยรับ transaction client มาใน Callback
    // ตอนนี้ใช้ ITransactionClient แทน 'any' หรือ 'unknown'
    runInTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T>;
}
