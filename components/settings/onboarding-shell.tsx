'use client'

import {LogOut} from "lucide-react"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {Button} from "@/components/ui/button"
import {TenantNotice} from "@/components/tenant/tenant-notice"
import type {TenantNotice as TenantNoticeData} from "@/server/tenant/domain/services/tenantStatusEvaluation.service"
import {DashboardProfile, DashboardProfileProvider, DashboardWorkSpace} from "@/components/dashboard/dashboard-profile-context"
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"
import {signOutUser} from "@/hooks/signOutRequest"
import {useSignOut} from "@/hooks/useSignOut"
import {WorkspaceManageLink} from "@/components/settings/workspace-manage-link"
import {PRODUCT} from "@/server/share/config/product"

export interface OnboardingShellProps {
    children: React.ReactNode
    profile: DashboardProfile | null
    workSpace: DashboardWorkSpace | null
    checklist: IResponseOnboardingChecklistStatus | null
    permissions: string[]
    tenantNotice: TenantNoticeData
}

// Chrome เฉพาะช่วง onboarding ยังไม่ครบ — ไม่มี Sidebar/TopBar โดยตั้งใจ (ผู้ใช้ยังไม่ควรเห็นเมนูอื่นที่เข้า
// ไม่ได้อยู่ดี เพราะ (protected)/layout.tsx บล็อกไว้แล้ว) เน้นความรู้สึกอยากทำต่อให้จบ ไม่ใช่หน้า dashboard
// ทั่วไปที่มีตั้งค่าแทรกอยู่ — ยังคง DashboardProfileProvider ไว้เพราะหน้า settings ที่ไม่ required (เช่น
// /settings/information, /settings/profile) ยังเรียก useDashboardProfile() อยู่และต้องมี context ให้เรียก
export function OnboardingShell({children, profile, workSpace, checklist, permissions, tenantNotice}: OnboardingShellProps) {
    const {isSigningOut, signOut: handleSignOut} = useSignOut(signOutUser)


    return (
        <DashboardProfileProvider profile={profile} workSpace={workSpace} checklist={checklist} permissions={permissions}>
            <div className="min-h-screen bg-gradient-to-b from-primary/10 via-background to-background">
                <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-10 sm:px-6 lg:px-8">
                    {/* B1 — แถบแจ้งเตือนแผน/ลิงก์พื้นที่ทำงานเป็นของ platform: ซ่อนจากร้านด้วย PRODUCT (component คงไว้) */}
                    {PRODUCT.showPlanUi && (
                        <TenantNotice
                            notice={tenantNotice}
                            canPurchasePlan={permissions.includes("purchase_plan")}
                            className="mb-6"
                        />
                    )}
                    {/* K17 — ไม่มี Sidebar ช่วงนี้ ลิงก์ไป /workspaces จึงอยู่ที่นี่ (ย้ายมาจาก settings layout) */}
                    <div className="flex items-center justify-between gap-2">
                        {PRODUCT.showWorkspaceSwitcher && <WorkspaceManageLink/>}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="ml-auto text-muted-foreground"
                            disabled={isSigningOut}
                            onClick={handleSignOut}
                        >
                            <LogOut className="mr-2 h-4 w-4"/>
                            {t(MessageKeyMap.content.logOut)}
                        </Button>
                    </div>
                    <header className="mb-10 text-center">
                        {workSpace?.logoUrl && (
                            <img
                                src={workSpace.logoUrl}
                                alt={workSpace.name}
                                className="mx-auto mb-4 h-14 w-14 rounded-2xl object-cover shadow-sm"
                            />
                        )}
                        <h1 className="text-2xl font-bold text-foreground md:text-3xl">
                            ยินดีต้อนรับสู่ {workSpace?.name || "ร้านของคุณ"}
                        </h1>
                        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
                            เหลืออีกไม่กี่ขั้นตอนก็พร้อมใช้งานเต็มรูปแบบแล้ว — ตั้งค่าให้ครบเพื่อเริ่มจดออเดอร์ของร้านได้ทันที
                        </p>
                    </header>
                    <main className="flex-1 pb-10">{children}</main>
                </div>
            </div>
        </DashboardProfileProvider>
    )
}
