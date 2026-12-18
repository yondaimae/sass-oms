import {MailCheck} from "lucide-react"
import {AuthPageShell} from "@/components/auth/auth-page-shell"
import {ResendVerificationForm} from "@/components/auth/resend-verification-form"

// C1 — หลังสมัคร: บอกให้ไปกดลิงก์ยืนยันในอีเมล + ส่งซ้ำได้ — อีเมลใน query string ใช้แสดงผลอย่างเดียว (ไม่ใช้ตัดสินสิทธิ์อะไร)
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
const Page = async ({searchParams}: { searchParams: Promise<{ email?: string }> }) => {
    const {email = ""} = await searchParams;
    return (
        <AuthPageShell
            subtitle="อีกขั้นเดียวก็เริ่มใช้งานได้"
            title="ตรวจสอบอีเมลของคุณ"
            description={email
                ? <>เราส่งลิงก์ยืนยันไปที่ <span className="font-medium text-foreground">{email}</span> แล้ว</>
                : "เราส่งลิงก์ยืนยันไปที่อีเมลที่คุณใช้สมัครแล้ว"}
        >
            <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                    <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary"/>
                    <span>เปิดอีเมลแล้วกด &quot;ยืนยันอีเมล&quot; เพื่อเริ่มใช้งาน — ถ้าไม่เจอ ลองดูในจดหมายขยะ หรือขอให้ส่งใหม่</span>
                </div>
                <ResendVerificationForm defaultEmail={email}/>
            </div>
        </AuthPageShell>
    )
}
export default Page;
