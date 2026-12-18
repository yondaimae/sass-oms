"use client"

import Link from "next/link"
import {LogOut, ShieldCheck} from "lucide-react"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {Button} from "@/components/ui/button"
import {signOutPlatformAdmin} from "@/hooks/signOutRequest"
import {useSignOut} from "@/hooks/useSignOut"
import type {AppVersion} from "@/server/share/libs/appVersion"

// admin เห็น short revision ด้วย (ผู้ใช้ทั่วไปเห็นแค่ v<X.Y.Z> ใน sidebar) — ตรงกับ `make version` บน VPS
export function AdminShell({children, appVersion}: { children: React.ReactNode; appVersion?: AppVersion }) {
    const {isSigningOut, signOut: handleSignOut} = useSignOut(signOutPlatformAdmin)


    return (
        <div className="min-h-screen bg-background">
            <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-4 md:px-6">
                <div className="flex items-center gap-6">
                    <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--primary-light)]">
                            <ShieldCheck className="h-4 w-4 text-primary"/>
                        </div>
                        <span className="text-sm font-semibold text-foreground">ผู้ดูแลระบบ</span>
                    </div>
                    <nav className="flex items-center gap-4 text-sm">
                        <Link href="/admin/plan-purchases" className="font-medium text-foreground hover:text-primary">
                            การซื้อแผน
                        </Link>
                        <Link href="/admin/payment-settings" className="font-medium text-foreground hover:text-primary">
                            {t(MessageKeyMap.content.paymentSettingNav)}
                        </Link>
                    </nav>
                </div>
                <div className="flex items-center gap-3">
                    {appVersion && (
                        <span data-testid="app-version" className="font-mono text-xs text-muted-foreground">
                            {appVersion.revision ? `${appVersion.label} (${appVersion.revision})` : appVersion.label}
                        </span>
                    )}
                    <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={isSigningOut}>
                        <LogOut className="mr-2 h-4 w-4"/>ออกจากระบบ
                    </Button>
                </div>
            </header>
            <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6">{children}</main>
        </div>
    )
}
