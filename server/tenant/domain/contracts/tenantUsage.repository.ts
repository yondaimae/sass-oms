// contract ของ tenant ต่อ rooms/users — นับการใช้งานทั้ง tenant เพื่อเช็คโควตาก่อนเปลี่ยนแผน (BR-37)
// implement โดย RoomPublicService / ProfilePublicService

export interface ITenantRoomUsageRepository {
    countByTenantId(tenantId: string): Promise<number>;
}

// owner ที่อยู่หลายหอ = 1 ที่นั่ง (กติกาเดียวกับการเช็คโควตาตอนเพิ่มผู้ใช้)
export interface ITenantSeatUsageRepository {
    countSeatsByTenantId(tenantId: string): Promise<number>;
}
