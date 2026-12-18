import {calendarMonthOf, IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {SpecialChargeBillingCycleLockedError} from "@/server/billing/domain/errors/billing.error";
import {isBillingCycleLockBypassed} from "@/server/share/libs/devEnv";

// Binary/whole-record lock (ไม่ split-aware เหมือน AdjustmentEditableGuardService) — SpecialCharge เป็น
// one-off ผูกกับ occurredAt เดียว ไม่มี "อนาคต" ให้ preserve เหมือน Adjustment ที่เป็น range ดู
// docs/feature/billing/edit-invoice-special-charge.md ข้อ P1.1
export class SpecialChargeEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {
    }

    public async isLocked(workSpaceId: string, occurredAt: Date): Promise<boolean> {
        if (isBillingCycleLockBypassed()) return false;
        // เดือนปฏิทินเดียวกับที่ generation อ่าน — เดิมใช้ช่วงรอบ (วันตัดรอบ) ทำให้ค่าที่ลงวันที่หลังตัดรอบของเดือนที่ออกบิลแล้วหลุด
        // docs/fix/billing/draft-removals-and-charge-month.md Rule B
        const {month, year} = calendarMonthOf(occurredAt);
        return this.billingCycleRepository.isMonthLocked(workSpaceId, month, year);
    }

    // ห้ามสร้างแถวใหม่ที่ occurredAt ตกอยู่ใน cycle ที่ generate ไปแล้ว — ต้องเพิ่มผ่าน Edit Invoice (op: 'create') แทน
    public async assertCreatable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }

    // Freeze ทั้ง record เมื่อ invoice ไปแล้ว (รวม isPaid) — แก้ได้เฉพาะผ่าน Edit Invoice revise op เท่านั้น
    public async assertUpdatable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }

    public async assertDeletable(workSpaceId: string, occurredAt: Date): Promise<void> {
        if (await this.isLocked(workSpaceId, occurredAt)) throw new SpecialChargeBillingCycleLockedError();
    }
}
