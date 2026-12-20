import {packTypeListAction} from "@/server/catalog/infrastructure/actions/packTypeList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {PackTypesPageClient} from "./pack-types-page-client"

// B3 — แพ็ก (SSR-first) — docs/feature/bakery/B3-pack-types-presets.md
// อยู่ใต้ /settings (ไม่อยู่ใต้ (protected)) — เป็นหน้าบังคับตอนตั้งค่าครั้งแรก (hasPackType)
// ไม่มีสิทธิ์ (403) = รายการว่าง — Client Component เรียก useRequirePermission('view_pack_type') พาไป access-denied เอง
// อ่านพังแบบอื่น = การ์ด error + ลองใหม่ (ไม่ให้ดูเหมือน "ยังไม่มีแพ็ก" แล้วเจ้าของเพิ่มซ้ำ — แบบเดียวกับ B2 review M3)
export default async function PackTypesPage() {
    const result = await packTypeListAction()
    if (isResponseError(result)) return <PackTypesPageClient initialData={[]} loadFailed={result.statusCode !== 403}/>
    return <PackTypesPageClient initialData={result}/>
}
