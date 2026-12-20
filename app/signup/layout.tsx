import {notFound} from "next/navigation"
import {PRODUCT} from "@/server/share/config/product"

// B1 — ร้านเดียวปิดการสมัคร (พนักงานเข้าทางคำเชิญ) → /signup และ /signup/check-email ตอบ 404
// gate ที่ server layout เพราะ page.tsx เป็น Client Component (notFound() ใช้ได้ฝั่ง server) — โค้ดหน้าสมัครคงไว้ (platform)
// ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md ข้อ B
export default function SignUpLayout({children}: { children: React.ReactNode }) {
    if (!PRODUCT.signupEnabled) notFound()
    return children
}
