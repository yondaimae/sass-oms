import Link from "next/link"
import {Building2, ChevronLeft} from "lucide-react"
import {Button} from "@/components/ui/button"

export default function NotFound() {
    return (
        <div
            className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-primary">
                <Building2 className="h-7 w-7 text-primary-foreground"/>
            </div>

            <h1 className="mt-8 text-3xl font-bold text-foreground md:text-4xl">
                ไม่พบหน้าที่คุณต้องการ
            </h1>
            <p className="mt-3 text-muted-foreground">
                หน้านี้อาจถูกย้าย ลบ หรือยังไม่เปิดให้ใช้งาน กรุณาตรวจสอบลิงก์อีกครั้ง
            </p>

            <Button asChild className="mt-8 bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]">
                <Link href="/">
                    <ChevronLeft className="h-4 w-4"/>
                    กลับ
                </Link>
            </Button>
        </div>
    )
}
