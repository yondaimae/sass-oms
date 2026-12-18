import {Building2, UserX} from "lucide-react"
import {SignOutButton} from "./sign-out-button"

// ผู้ใช้ที่ login อยู่แต่ถูกลบออกจากทุกหอพัก — อยู่นอก app/(dashboard)/ ตั้งใจ (layout ของ dashboard authorize ไม่ผ่าน) และไม่เรียก
// action ที่ต้อง authorize — proxy.ts ยัง auth-gate route นี้ (default-deny) ดู docs/fix/auth/removed-member-signin.md
export default function NoWorkspacePage() {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-destructive">
                <UserX className="h-7 w-7 text-destructive-foreground"/>
            </div>

            <h1 className="mt-8 text-2xl font-bold text-foreground md:text-3xl">
                บัญชีนี้ไม่ได้เป็นสมาชิกของหอพักใดแล้ว
            </h1>
            <p className="mt-3 max-w-md text-muted-foreground">
                กรุณาติดต่อเจ้าของหอพักเพื่อขอเข้าใช้งานอีกครั้ง
            </p>

            <SignOutButton/>

            <div className="mt-10 flex items-center gap-2 text-xs text-muted-foreground/60">
                <Building2 className="h-3.5 w-3.5"/>
                <span style={{color: "#cb0032"}}>CodeNormal</span>&nbsp;<span style={{color: "#00cba9"}}>Dorm</span>
            </div>
        </div>
    )
}
