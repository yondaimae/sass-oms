import {redirect} from "next/navigation"
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"

// ลำดับเดียวกับ 5 ขั้นตอนของ wizard เดิม (บวก ข้อมูลหอพัก นำหน้า และ rooms ต่อท้าย) — redirect ไปหน้า
// required แรกที่ยังไม่ครบ
const REQUIRED_PAGE_PRIORITY: {key: keyof IResponseOnboardingChecklistStatus; href: string}[] = [
    {key: "hasWorkSpaceProfile", href: "/settings/information"},
    {key: "hasPaymentMethod", href: "/settings/payment-methods"},
    {key: "hasCommonExpense", href: "/settings/common-expenses"},
    {key: "hasUtilitySetting", href: "/settings/utility-rates"},
    {key: "hasBillingConfig", href: "/settings/billing-config"},
    {key: "hasRoom", href: "/settings/rooms"},
]

export default async function SettingsPage() {
    const checklist = await onboardingChecklistReadAction()
    if (!isResponseError(checklist)) {
        const firstIncomplete = REQUIRED_PAGE_PRIORITY.find((page) => !checklist[page.key])
        if (firstIncomplete) {
            redirect(firstIncomplete.href)
            return
        }
    }
    redirect("/settings/profile")
}
