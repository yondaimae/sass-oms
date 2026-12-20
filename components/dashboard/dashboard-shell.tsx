"use client"

import {useState} from "react"
import {Menu} from "lucide-react"
import {Sidebar} from "@/components/dashboard/sidebar"
import {TopBar} from "@/components/dashboard/top-bar"
import {DashboardProfile, DashboardProfileProvider, DashboardWorkSpace} from "@/components/dashboard/dashboard-profile-context"
import {Button} from "@/components/ui/button"
import {TenantNotice} from "@/components/tenant/tenant-notice"
import type {TenantNotice as TenantNoticeData} from "@/server/tenant/domain/services/tenantStatusEvaluation.service"
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"
import type {MenuTreeNode} from "@/server/tenant/domain/services/menuAccess.service"
import {PRODUCT} from "@/server/share/config/product"

interface DashboardShellProps {
    children: React.ReactNode
    profile: DashboardProfile | null
    workSpace: DashboardWorkSpace | null
    checklist: IResponseOnboardingChecklistStatus | null
    menuItems: MenuTreeNode[]
    permissions: string[]
    tenantNotice: TenantNoticeData
    appVersion?: string
}

export function DashboardShell({children, profile, workSpace, checklist, menuItems, permissions, tenantNotice, appVersion}: DashboardShellProps) {
    const [sidebarOpen, setSidebarOpen] = useState(false)

    return (
        // print:min-h-0 — บางหน้า (billing generate/report/audit-log) มี print:hidden ครอบเนื้อหาของตัวเองแล้ว
        // ซ่อนตอนพิมพ์เหลือแค่ใบเสร็จ/รายงาน แต่ shell นี้ครอบอยู่ชั้นนอกสุดอีกที — ถ้าไม่ทับ min-h-screen
        // (min-height:100vh) ตรงนี้ด้วย มันจะบังคับความสูงหน้ากระดาษอย่างน้อย 1 viewport เสมอ ดันเนื้อหาที่ควร
        // พอดี 1 หน้าให้ล้นไปหน้าเปล่าที่ 2 (ดู docs/feature/billing/print-invoice-by-room.md)
        <DashboardProfileProvider profile={profile} workSpace={workSpace} checklist={checklist} permissions={permissions}>
            <div className="min-h-screen print:min-h-0 bg-background">
                {/* Mobile sidebar overlay */}
                {sidebarOpen && (
                    <div
                        className="fixed inset-0 z-40 bg-foreground/20 backdrop-blur-sm lg:hidden"
                        onClick={() => setSidebarOpen(false)}
                    />
                )}

                {/* Sidebar — ซ่อนตอนพิมพ์เสมอ ไม่ว่าหน้าลูกจะเป็นหน้าพิมพ์หรือไม่ */}
                <div className="print:hidden">
                    <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} menuItems={menuItems} appVersion={appVersion}/>
                </div>

                {/* Main content */}
                <div className="lg:pl-64 print:pl-0">
                    <div className="print:hidden">
                        <TopBar onMenuClick={() => setSidebarOpen(true)}>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="lg:hidden"
                                onClick={() => setSidebarOpen(true)}
                            >
                                <Menu className="h-5 w-5"/>
                                <span className="sr-only">เปิดแถบด้านข้าง</span>
                            </Button>
                        </TopBar>
                    </div>

                    {/* B1 — แถบแจ้งเตือนแผนเป็นของ platform: ซ่อนจากร้านด้วย PRODUCT (component คงไว้) */}
                    {PRODUCT.showPlanUi && (
                        <TenantNotice
                            notice={tenantNotice}
                            canPurchasePlan={permissions.includes("purchase_plan")}
                            className="px-4 pt-4 md:px-6 lg:px-8"
                        />
                    )}

                    <main className="p-4 md:p-6 lg:p-8 print:p-0">
                        {children}
                    </main>
                </div>
            </div>
        </DashboardProfileProvider>
    )
}
