import {presetListAction} from "@/server/catalog/infrastructure/actions/presetList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {PresetsPageClient} from "./presets-page-client"

// B3 — สูตร (SSR-first) — docs/feature/bakery/B3-pack-types-presets.md · ไม่บังคับตอนตั้งค่าครั้งแรก
// อ่านด้วย view_preset ตัวเดียว (ได้ทั้งสูตร + ตัวเลือกแพ็ก/แป้ง/ไส้) · 403 = ว่าง (useRequirePermission พาไป access-denied) · พังแบบอื่น = การ์ด error
const EMPTY = {presets: [], packTypes: [], products: []}

export default async function PresetsPage() {
    const result = await presetListAction()
    if (isResponseError(result)) return <PresetsPageClient initialData={EMPTY} loadFailed={result.statusCode !== 403}/>
    return <PresetsPageClient initialData={result}/>
}
