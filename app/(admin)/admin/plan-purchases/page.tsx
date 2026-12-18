import {adminTenantPlanPurchaseListAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE} from "@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto"
// ห้าม import ค่าอื่นนอกจาก component จากไฟล์ "use client" — Server Component จะได้ client reference แทนค่าจริง
import {PlanPurchasesPageClient} from "./plan-purchases-page-client"

const STATUSES = ["PENDING", "AWAITING_PAYMENT", "APPROVED", "REJECTED", "CANCELED"] as const
type Status = (typeof STATUSES)[number]

// SSR-first (CLAUDE.md "Frontend: State & Data Fetching Pattern") — สถานะ/หน้าอยู่ใน search param เพื่อให้ server ดึงข้อมูลตรงๆ
export default async function AdminPlanPurchasesPage({searchParams}: { searchParams: Promise<{ status?: string; page?: string }> }) {
    const params = await searchParams
    const status: Status = STATUSES.find((s) => s === params.status) ?? "PENDING"
    const parsedPage = Number.parseInt(params.page ?? "1", 10)
    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1

    const res = await adminTenantPlanPurchaseListAction({
        status,
        skip: (page - 1) * TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE,
        take: TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE,
    })

    return (
        <PlanPurchasesPageClient
            initialData={isResponseError(res) ? {items: [], total: 0} : res}
            status={status}
            page={page}
            pageSize={TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE}
            loadError={isResponseError(res) ? res.message : undefined}
        />
    )
}
