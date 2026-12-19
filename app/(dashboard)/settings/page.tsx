import {redirect} from "next/navigation"
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"
import {SETTINGS_INFORMATION, settingsHomeFor} from "@/components/settings/settingsHome"

// S2a — ร้านขนมบังคับแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md) — redirect ไปหน้า required แรกที่ยังไม่ครบ
// B2/B3 จะเพิ่มสินค้า/แพ็ก ต่อท้ายรายการนี้
const REQUIRED_PAGE_PRIORITY: {key: keyof IResponseOnboardingChecklistStatus; href: string}[] = [
    {key: "hasWorkSpaceProfile", href: SETTINGS_INFORMATION},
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
    // ตั้งค่าครบแล้ว (หรืออ่าน checklist พัง = fail-open) → หน้าที่ role เปิดได้จริง (M1) — permission อ่านสดจาก DB ไม่ cache
    // อ่าน permission พัง = [] → หน้าโปรไฟล์ที่ไม่ต้องใช้ permission (ไม่พาไปหน้าที่อาจถูกปฏิเสธ)
    const permissions = await permissionListAction()
    redirect(settingsHomeFor(isResponseError(permissions) ? [] : permissions))
}
