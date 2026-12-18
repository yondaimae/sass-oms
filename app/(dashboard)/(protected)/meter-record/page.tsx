import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {meterRecordListAction} from "@/server/meter/infrastructure/actions/meterRecordList.action";
import {roomListAction} from "@/server/rooms/infrastructure/actions/roomList.action";
import {billingConfigReadAction} from "@/server/billing/infrastructure/actions/billingConfigRead.action";
import {billingCycleFindByPeriodAction} from "@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action";
import {resolveMeterCycle} from "./components/meterRecord.types";
import {MeterRecordPageClient} from "./meter-record-page-client";
import {loadDefaultCycle} from "../loadDefaultCycle";

// SSR-first — อ่านข้อมูลทุกอย่างของ render แรกบน server พร้อมกัน ไม่มี server action จาก browser ตอนเปิดหน้า
// ดู docs/fix/meter/meter-record-ssr-first.md Rule A/B
export default async function MeterRecordPage({searchParams}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    // ไม่มีเดือนใน URL → เดือนเริ่มต้นตามวันตัดรอบ (1 พ.ย. ต.ค. ยังไม่ออกบิล → ต.ค.) ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
    // (เลขมิเตอร์/ห้องไม่ขึ้นกับเดือน — เริ่มอ่านพร้อมกันก่อน)
    const listsPromise = Promise.all([
        meterRecordListAction({skip: 0, take: 1000}),
        roomListAction({skip: 0, take: 1000}),
    ]);
    const selected = resolveMeterCycle(await searchParams);
    const billingConfigRes = await billingConfigReadAction();
    const cutOffDay = isResponseError(billingConfigRes) ? 0 : billingConfigRes.cutOffDay;
    const {cycleMonth, cycleYear} = selected ?? await loadDefaultCycle(cutOffDay, new Date());
    const [[meterRecordRes, roomRes], billingCycleRes] = await Promise.all([
        listsPromise,
        billingCycleFindByPeriodAction({month: cycleMonth, year: cycleYear}),
    ]);

    return (
        <MeterRecordPageClient
            cycleMonth={cycleMonth}
            cycleYear={cycleYear}
            meterRecords={isResponseError(meterRecordRes) ? [] : meterRecordRes.data}
            rooms={isResponseError(roomRes) ? [] : roomRes.data}
            cutOffDay={cutOffDay}
            billingCycle={billingCycleRes && !isResponseError(billingCycleRes) ? billingCycleRes : null}
        />
    );
}
