"use client"

import Link from "next/link"
import {usePathname} from "next/navigation"
import {Shield, User} from "lucide-react"
import {Card, CardContent} from "@/components/ui/card"
import {cn} from "@/server/share/libs/helper"

// เฉพาะ "โปรไฟล์"/"ความปลอดภัย" (personal account settings) เข้าถึงผ่าน TopBar avatar dropdown เท่านั้น
// ตั้งใจไม่รวมกับ "ตั้งค่าระบบ" (workspace/system settings เช่น /settings/information) ใน Sidebar หลัก —
// คนละ concern กัน แม้จะใช้ path prefix /settings/* ร่วมกัน (ดู sidebar.tsx: isNavActive แยกกันไม่ให้
// /settings/profile หรือ /settings/security ไป trigger active/expand ของ "ตั้งค่าระบบ")
const settingsNavigation = [
    {id: "profile", label: "โปรไฟล์", icon: User, href: "/settings/profile"},
    {id: "security", label: "ความปลอดภัย", icon: Shield, href: "/settings/security"},
] as const

export default function SettingsLayout({children}: { children: React.ReactNode }) {
    const pathname = usePathname()

    return (
        <>
            {/* Page header */}
            <div className="mb-6 lg:mb-8">
                <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
                    การตั้งค่า
                </h1>
                <p className="mt-1 text-sm text-muted-foreground sm:text-base">
                    จัดการการตั้งค่าบัญชีและความชอบส่วนตัวของคุณ
                </p>
            </div>

            {/* Two-column layout */}
            <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
                {/* Settings navigation - horizontal on mobile, vertical on desktop */}
                <nav className="w-full lg:w-64 lg:shrink-0">
                    {/* Mobile: horizontal scrollable tabs */}
                    <div className="flex gap-2 overflow-x-auto pb-2 lg:hidden">
                        {settingsNavigation.map((item) => (
                            <Link
                                key={item.id}
                                href={item.href}
                                className={cn(
                                    "flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors",
                                    pathname === item.href
                                        ? "bg-primary text-primary-foreground"
                                        : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                            >
                                <item.icon className="h-4 w-4"/>
                                {item.label}
                            </Link>
                        ))}
                    </div>

                    {/* Desktop: vertical navigation list */}
                    <Card className="hidden lg:block">
                        <CardContent className="p-2">
                            <ul className="space-y-1">
                                {settingsNavigation.map((item) => (
                                    <li key={item.id}>
                                        <Link
                                            href={item.href}
                                            className={cn(
                                                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                                                pathname === item.href
                                                    ? "bg-primary/10 text-primary"
                                                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                            )}
                                        >
                                            <item.icon className="h-5 w-5"/>
                                            {item.label}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                    </Card>
                </nav>

                {/* Settings content */}
                <div className="flex-1 space-y-6">
                    {children}
                </div>
            </div>
        </>
    )
}
