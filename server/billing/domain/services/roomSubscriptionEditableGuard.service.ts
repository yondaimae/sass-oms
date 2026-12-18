import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {RoomSubscriptionBillingCycleLockedError} from "@/server/billing/domain/errors/billing.error";
import {isBillingCycleLockBypassed} from "@/server/share/libs/devEnv";

// Binary/whole-record lock, ไม่มี field ช่วงเวลาให้ split-aware แบบ Adjustment (RoomSubscription ไม่มี
// startMonth/endMonth) — reuse findLatestCycleMonthInPeriod เดิมโดยใช้ createdAt ของแถวเป็น anchor ของ
// "เดือนแรกที่มีผล" แล้วเปิดช่วงถึง 9999-12 (ไม่มีวันหมดอายุ) ดู
// docs/feature/billing/edit-invoice-room-subscription.md ข้อ 4.1 — create ไม่ล็อก (ไม่มี field ให้ระบุ
// วันย้อนหลัง จึงไม่มีทางสร้างแถวใหม่ที่กระทบเดือนที่ generate ไปแล้ว)
export class RoomSubscriptionEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {
    }

    private async findLockedUntilMonth(workSpaceId: string, createdAt: Date): Promise<string | null> {
        if (isBillingCycleLockBypassed()) return null;
        const ym = `${createdAt.getFullYear()}-${String(createdAt.getMonth() + 1).padStart(2, '0')}`;
        return this.billingCycleRepository.findLatestCycleMonthInPeriod(workSpaceId, ym, '9999-12');
    }

    public async isLocked(workSpaceId: string, createdAt: Date): Promise<boolean> {
        return (await this.findLockedUntilMonth(workSpaceId, createdAt)) !== null;
    }

    public async assertUpdatable(workSpaceId: string, createdAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, createdAt)) throw new RoomSubscriptionBillingCycleLockedError();
    }

    public async assertDeletable(workSpaceId: string, createdAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, createdAt)) throw new RoomSubscriptionBillingCycleLockedError();
    }
}
