import {BillingCycleEventProps} from "@/server/billing/domain/entities/billingCycleEvent.entity";

export interface IBillingCycleEventRepository {
    // workSpaceId ใช้ resolve ชื่อห้องผ่าน RoomPublicService (phase 5b)
    listByCycle(billingCycleId: string, workSpaceId: string): Promise<BillingCycleEventProps[]>;
}
