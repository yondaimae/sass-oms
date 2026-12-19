// contract ของ tenant ต่อ users — นับการใช้งานทั้ง tenant เพื่อเช็คโควตาก่อนเปลี่ยนแผน (BR-37)
// implement โดย ProfilePublicService (S2a ลบโควตาห้องแล้ว)

// owner ที่อยู่หลายหอ = 1 ที่นั่ง (กติกาเดียวกับการเช็คโควตาตอนเพิ่มผู้ใช้)
export interface ITenantSeatUsageRepository {
    countSeatsByTenantId(tenantId: string): Promise<number>;
}
