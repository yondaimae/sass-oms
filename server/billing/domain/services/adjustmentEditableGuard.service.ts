import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {AdjustmentBillingCycleLockedError} from "@/server/billing/domain/errors/billing.error";
import {isBillingCycleLockBypassed} from "@/server/share/libs/devEnv";

interface AdjustmentIdentity {
    startMonth: string;
    endMonth: string;
    name: string;
    amount: number;
    type: string;
}

export class AdjustmentEditableGuardService {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {
    }

    public async findLockedUntilMonth(workSpaceId: string, startMonth: string, endMonth: string): Promise<string | null> {
        if (isBillingCycleLockBypassed()) return null;
        return this.billingCycleRepository.findLatestCycleMonthInPeriod(workSpaceId, startMonth, endMonth);
    }

    // ห้ามสร้างแถวใหม่ที่ period คาบเกี่ยวเดือนที่ invoice ไปแล้วเลย — ต้องเพิ่มผ่าน Edit Invoice (op: 'create') แทน
    public async assertCreatable(workSpaceId: string, startMonth: string, endMonth: string): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, startMonth, endMonth);
        if (lockedUntil !== null) throw new AdjustmentBillingCycleLockedError();
    }

    // split-aware: ถ้ายังไม่มีเดือนไหนถูก invoice เลย แก้ได้อิสระ — ถ้ามีแล้ว อนุญาตเฉพาะ "ย่อ endMonth ลงมา"
    // โดยห้ามแตะ name/amount/type/startMonth และห้ามย่อต่ำกว่าเดือนที่ถูก invoice ไปแล้ว (ดู
    // docs/feature/billing/edit-invoice-adjustment.md ข้อ 5.1)
    public async assertUpdatable(workSpaceId: string, current: AdjustmentIdentity, next: AdjustmentIdentity): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, current.startMonth, current.endMonth);
        if (lockedUntil === null) return;

        const identityUnchanged = next.name === current.name && next.amount === current.amount && next.type === current.type;
        const startUnchanged = next.startMonth === current.startMonth;
        const endNotBelowLocked = next.endMonth >= lockedUntil;

        if (!identityUnchanged || !startUnchanged || !endNotBelowLocked) {
            throw new AdjustmentBillingCycleLockedError();
        }
    }

    // ลบได้เฉพาะแถวที่ยังไม่มีเดือนไหนถูก invoice เลยเท่านั้น
    public async assertDeletable(workSpaceId: string, startMonth: string, endMonth: string): Promise<void> {
        const lockedUntil = await this.findLockedUntilMonth(workSpaceId, startMonth, endMonth);
        if (lockedUntil !== null) throw new AdjustmentBillingCycleLockedError();
    }
}
