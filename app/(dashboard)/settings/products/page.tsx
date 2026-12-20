import {productListAction} from "@/server/catalog/infrastructure/actions/productList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {ProductsPageClient} from "./products-page-client"

// B2 — สินค้าและตัวเลือก (SSR-first) — docs/feature/bakery/B2-products-attributes.md
// อยู่ใต้ /settings (ไม่อยู่ใต้ (protected)) — เป็นหน้าบังคับตอนตั้งค่าครั้งแรก
// ไม่มีสิทธิ์ (403) = รายการว่าง — Client Component เรียก useRequirePermission('view_product') พาไป access-denied เอง
// อ่านพังแบบอื่น = การ์ด error + ลองใหม่ (review M3 — ไม่ให้ดูเหมือน "ยังไม่มีแป้ง" แล้วเจ้าของเพิ่มซ้ำ)
export default async function ProductsPage() {
    const result = await productListAction()
    if (isResponseError(result)) return <ProductsPageClient initialData={[]} loadFailed={result.statusCode !== 403}/>
    return <ProductsPageClient initialData={result}/>
}
