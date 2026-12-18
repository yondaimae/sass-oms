import Link from "next/link"
import {Building2, ChevronLeft, ShieldAlert} from "lucide-react"
import {Button} from "@/components/ui/button"

export default function AccessDeniedPage() {
    return (
        <div
            className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-destructive">
                <ShieldAlert className="h-7 w-7 text-destructive-foreground"/>
            </div>

            <h1 className="mt-8 text-3xl font-bold text-foreground md:text-4xl">
                คุณไม่มีสิทธิ์เข้าถึงหน้านี้
            </h1>
            <p className="mt-3 text-muted-foreground">
                กรุณาติดต่อเจ้าของหอพักหรือผู้ดูแลระบบเพื่อขอสิทธิ์การเข้าใช้งาน
            </p>

            <Button asChild className="mt-8 bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]">
                <Link href="/">
                    <ChevronLeft className="h-4 w-4"/>
                    กลับหน้าแรก
                </Link>
            </Button>

            <div className="mt-10 flex items-center gap-2 text-xs text-muted-foreground/60">
                <Building2 className="h-3.5 w-3.5"/>
                <span style={{color: "#cb0032"}}>CodeNormal</span>&nbsp;<span style={{color: "#00cba9"}}>Dorm</span>
            </div>
        </div>
    )
}
