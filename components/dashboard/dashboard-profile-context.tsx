"use client"

import {createContext, useContext, useMemo} from "react"
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"

export interface DashboardProfile {
    firstName: string
    lastName: string
    email: string
    phone?: string | null
    avatarUrl?: string | null
    avatarPath?: string | null
    avatarBucket?: string | null
}

export interface DashboardWorkSpace {
    name: string
    description?: string | null
    logoUrl?: string | null
    logoPath?: string | null
    logoBucket?: string | null
    address?: string | null
    mobile?: string | null
    phone?: string | null
    setupCompletedAt?: Date | null
}

interface DashboardProfileContextValue {
    profile: DashboardProfile | null
    workSpace: DashboardWorkSpace | null
    checklist: IResponseOnboardingChecklistStatus | null
    permissions: string[]
    // permission-aware UI (ซ่อน/แสดงปุ่มตาม permission ของ actor) — เป็นแค่ UX polish ไม่ใช่ security boundary
    // ใหม่ (server action ยัง enforce requiredPermission จริงอยู่แล้ว) ดู docs/feature/users/permission-aware-ui.md
    hasPermission: (key: string) => boolean
}

const DashboardProfileContext = createContext<DashboardProfileContextValue | undefined>(undefined)

interface DashboardProfileProviderProps extends Omit<DashboardProfileContextValue, 'hasPermission'> {
    children: React.ReactNode
}

export function DashboardProfileProvider({profile, workSpace, checklist, permissions, children}: DashboardProfileProviderProps) {
    // DashboardShell มี state ของตัวเอง (เช่น sidebarOpen) ที่ re-render บ่อย — ถ้าไม่ useMemo ตรงนี้
    // value ใหม่จะถูกสร้างทุก render แม้ profile/workSpace (มาจาก props เดิม) ไม่เปลี่ยนเลย ทำให้ทุก
    // consumer ของ context นี้ re-render ตามไปด้วยโดยไม่จำเป็น (เช่น ทำให้ SettingsPage คำนวณ
    // defaultValues ใหม่ แล้วไป trigger form.reset() ใน ProfileInfoForm ทิ้งข้อมูลที่ user พิมพ์ค้างไว้)
    const value = useMemo(() => ({
        profile,
        workSpace,
        checklist,
        permissions,
        hasPermission: (key: string) => permissions.includes(key),
    }), [profile, workSpace, checklist, permissions])
    return (
        <DashboardProfileContext.Provider value={value}>
            {children}
        </DashboardProfileContext.Provider>
    )
}

// อ่านค่า profile/workSpace ที่ app/(dashboard)/layout.tsx fetch ครั้งเดียวแล้ว broadcast ผ่าน context นี้
// — ต้องเรียกภายใต้ DashboardProfileProvider (DashboardShell) เท่านั้น ทุกหน้าถูก migrate มาอยู่ใต้
// app/(dashboard)/ หมดแล้วจึงไม่ต้องมี fallback self-fetch อีกต่อไป
export function useDashboardProfile(): DashboardProfileContextValue {
    const ctx = useContext(DashboardProfileContext)
    if (!ctx) {
        throw new Error("useDashboardProfile must be used within DashboardProfileProvider")
    }
    return ctx
}
