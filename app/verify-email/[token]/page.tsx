import {AuthPageShell} from "@/components/auth/auth-page-shell"
import {VerifyEmailClient} from "./verify-email-client"

// C1 — ลิงก์จากอีเมล "Confirm signup" (Supabase template → /verify-email/{{ .TokenHash }}) — หน้านี้ไม่ยืนยันเองตอนโหลด
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
const Page = async ({params}: { params: Promise<{ token: string }> }) => {
    const {token} = await params;
    return (
        <AuthPageShell
            subtitle="ยืนยันอีเมลเพื่อเริ่มใช้งาน"
            title="ยืนยันอีเมล"
            description="กดปุ่มด้านล่างเพื่อยืนยันอีเมลและเข้าสู่ระบบ"
        >
            <VerifyEmailClient token={token}/>
        </AuthPageShell>
    )
}
export default Page;
