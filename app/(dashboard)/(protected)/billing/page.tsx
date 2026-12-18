import {billingStaticDataReadAction} from "@/server/billing/infrastructure/actions/billingStaticDataRead.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {BillingPageClient} from "./components/BillingPageClient";
import {loadDefaultCycle} from "../loadDefaultCycle";

// เรียก billingStaticDataReadAction() ตรงๆ ที่นี่ (Server Component) แทนการเรียกจาก client useEffect —
// เป็น function call ในโปรเซสเดียวกัน ไม่ใช่ network round-trip เหมือนตอนเรียกจาก client จึงตัด waterfall
// (HTML เปล่า → hydrate → client เรียก action → รอ response) ทิ้งไปทั้งหมด ดู
// docs/feature/billing/server-render-billing-static-data.md
export default async function BillingGeneratePage() {
    const res = await billingStaticDataReadAction();
    const data = isResponseError(res) ? null : res;
    // เดือนเริ่มต้นเดียวกับหน้าจดมิเตอร์ ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
    const initialCycle = await loadDefaultCycle(data?.billingConfig?.cutOffDay ?? 0, new Date());

    return (
        <BillingPageClient
            initialRoomSubscriptions={data?.roomSubscriptions?.data ?? []}
            initialBillingConfig={data?.billingConfig ?? null}
            initialUtilitySettings={data?.utilitySettings?.data ?? []}
            initialMeterRecords={data?.meterRecords?.data ?? []}
            initialPaymentMethods={data?.paymentMethods?.data ?? []}
            initialCycleMonth={initialCycle.cycleMonth}
            initialCycleYear={initialCycle.cycleYear}
        />
    );
}
