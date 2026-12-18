import {StatsCards} from "@/components/dashboard/stats-cards"
import {RoomStatusTable} from "@/components/dashboard/room-status-table"
import {NeedsAttention} from "@/components/dashboard/needs-attention"
import {PaymentInfoBanner} from "@/components/dashboard/payment-info-banner"
import {roomListAction} from "@/server/rooms/infrastructure/actions/roomList.action"
import {billingCycleAction} from "@/server/billing/infrastructure/actions/billingCycle.action"
import {dashboardAttentionReadAction} from "@/server/billing/infrastructure/actions/dashboardAttentionRead.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"

// platform admin ไม่มีทางเห็นหน้านี้เลย — ProtectedLayout (ครอบทุก route ใต้ (protected)) redirect ไป /admin/plan-purchases
// ให้ก่อนหน้านี้จะ render ด้วยซ้ำ ดู app/(dashboard)/(protected)/layout.tsx
export default async function DashboardPage() {
    const now = new Date()
    const [roomsRes, cycleRes, attentionRes] = await Promise.all([
        roomListAction({skip: 0, take: 1000}),
        billingCycleAction({
            filter: {cycleMonth: now.getMonth() + 1, cycleYear: now.getFullYear()},
            skip: 0,
            take: 1000,
        }),
        dashboardAttentionReadAction(),
    ])
    const rooms = isResponseError(roomsRes) ? [] : roomsRes.data
    const cyclePeriod = isResponseError(cycleRes) ? null : cycleRes
    // fail-open — section นี้พังต้องไม่ทำให้ทั้งหน้า dashboard พัง
    const attentionItems = isResponseError(attentionRes) ? [] : attentionRes

    return (
        <>
            <div className="mb-8">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">
                    แดชบอร์ด
                </h1>
                <p className="mt-1 text-muted-foreground">
                    ภาพรวมของหอพักคุณวันนี้
                </p>
            </div>

            {/* K9-3 — แสดงเองเฉพาะตอนไม่มีช่องทางชำระเงินที่เปิดใช้ (checklist สดจาก layout ไม่ query เพิ่ม) */}
            <PaymentInfoBanner className="mb-8"/>

            {attentionItems.length > 0 && (
                <div className="mb-8">
                    <NeedsAttention items={attentionItems}/>
                </div>
            )}

            <div data-tour="dashboard-stats">
                <StatsCards rooms={rooms} cyclePeriod={cyclePeriod}/>
            </div>

            <div className="mt-8" data-tour="dashboard-room-status">
                <RoomStatusTable rooms={rooms} cyclePeriod={cyclePeriod}/>
            </div>
        </>
    )
}
