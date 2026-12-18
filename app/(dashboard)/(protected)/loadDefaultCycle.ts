import {billingCycleFindByPeriodAction} from "@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {CycleMonth, currentCycle, defaultCycle, isCycleOpen, previousMonth} from "@/server/share/libs/billingMonth";

// เดือนเริ่มต้นของหน้าจดมิเตอร์และหน้าบิล (เมื่อไม่ได้เลือกเดือนเอง) — อ่านรอบบิลเดือนก่อนเฉพาะตอนเดือนนี้ยังไม่ถึงวันตัดรอบ
// อ่านไม่สำเร็จใช้เดือนนี้ (พฤติกรรมเดิม) ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
export async function loadDefaultCycle(cutOffDay: number, now: Date): Promise<CycleMonth> {
    const current = currentCycle(now);
    if (isCycleOpen(cutOffDay, current.cycleMonth, current.cycleYear, now)) return current;

    const previous = previousMonth(current.cycleMonth, current.cycleYear);
    const res = await billingCycleFindByPeriodAction({month: previous.cycleMonth, year: previous.cycleYear});
    if (isResponseError(res)) return current;
    return defaultCycle(cutOffDay, now, res !== null);
}
