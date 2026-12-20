import {redirect} from "next/navigation"
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {nextRequiredSettingsHref, settingsHomeFor} from "@/components/settings/settingsHome"

// redirect ไปหน้าบังคับแรกที่ยังไม่ครบ — รายการอยู่ที่ REQUIRED_SETTINGS_PAGES (components/settings/settingsHome.ts) ใช้ร่วมกับ
// (protected)/layout และ ForcedSetupChecklist · ข้ามหน้าที่ role เปิดไม่ได้ (B1) · B2 เพิ่มสินค้าและตัวเลือก
// docs/feature/bakery/B2-products-attributes.md

export default async function SettingsPage() {
    // permission อ่านสดจาก DB ไม่ cache (ตัดสินการนำทาง) · อ่านพัง = [] → หน้าโปรไฟล์ที่ไม่ต้องใช้ permission (ไม่พาไปหน้าที่อาจถูกปฏิเสธ)
    const [checklist, permissionResult] = await Promise.all([onboardingChecklistReadAction(), permissionListAction()])
    const permissions = isResponseError(permissionResult) ? [] : permissionResult
    if (!isResponseError(checklist)) {
        const firstIncomplete = nextRequiredSettingsHref(checklist, permissions)
        if (firstIncomplete) {
            redirect(firstIncomplete)
            return
        }
    }
    // ตั้งค่าครบแล้ว / ไม่มีหน้าบังคับที่ role เปิดได้ / อ่าน checklist พัง (fail-open) → หน้าที่ role เปิดได้จริง (M1)
    redirect(settingsHomeFor(permissions))
}
