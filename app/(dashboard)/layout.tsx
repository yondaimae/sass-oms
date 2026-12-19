import Link from "next/link"
import {redirect} from "next/navigation"
import {AlertTriangle} from "lucide-react"
import {DashboardShell} from "@/components/dashboard/dashboard-shell"
import {OnboardingShell} from "@/components/settings/onboarding-shell"
import {OnboardingCompleteRedirect} from "@/components/settings/onboarding-complete-redirect"
import {settingsHomeFor} from "@/components/settings/settingsHome"
import {Button} from "@/components/ui/button"
import {profileReadAction} from "@/server/users/infrastructure/actions/profileRead.action"
import {workSpaceProfileReadAction} from "@/server/tenant/infrastructure/actions/workSpaceProfileRead.action"
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action"
import {menuListAction} from "@/server/tenant/infrastructure/actions/menuList.action"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {tenantSummaryReadAction} from "@/server/tenant/infrastructure/actions/tenantSummaryRead.action"
import {WorkspaceTabGuard} from "@/components/dashboard/workspace-tab-guard"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {MessageKeyMap} from "@/messages"
import {isOnboardingComplete} from "@/server/billing/applications/dto/onboardingChecklist.dto"
import {readAppVersion} from "@/server/share/libs/appVersion"

export default async function DashboardLayout({children}: { children: React.ReactNode }) {
    const [profileRes, workSpaceRes, checklistRes, menuRes, permissionRes, tenantRes] = await Promise.all([
        profileReadAction(),
        workSpaceProfileReadAction(),
        onboardingChecklistReadAction(),
        menuListAction(),
        permissionListAction(),
        tenantSummaryReadAction(),
    ])

    // ผู้ใช้ผ่าน proxy.ts (redirect ไป /signin) มาแล้วตอนถึง layout นี้แปลว่า login อยู่แน่นอน — ถ้า action
    // ยัง error ต่อ (เช่น หา membership/profile ไม่เจอ, DB ล่ม) แสดงว่าเป็นปัญหาข้อมูลจริง ไม่ใช่ auth จึงไม่
    // redirect กลับ /signin (จะทำให้ user งงว่าทำไม login อยู่แล้วโดนเด้งออก) แต่แสดงหน้า error แทนการ render
    // DashboardShell ด้วย profile/workSpace เป็น null ต่อไป
    // ถูกลบออกจากทุกหอพักระหว่างที่ login อยู่ (หรือ sign-in ถอน session ไม่สำเร็จ) — ไม่ใช่ข้อมูลพัง ส่งไปหน้าที่ออกจากระบบได้
    // แทนหน้า error ที่ "ลองใหม่" วนกลับมาที่เดิม ดู docs/fix/auth/removed-member-signin.md
    if ([profileRes, workSpaceRes].some((res) => isResponseError(res) && res.code === MessageKeyMap.error.memberShipNotFound)) {
        redirect("/no-workspace")
    }
    if (isResponseError(profileRes) || isResponseError(workSpaceRes)) {
        const traceId = isResponseError(profileRes) ? profileRes.traceId : (isResponseError(workSpaceRes) ? workSpaceRes.traceId : undefined)
        return (
            <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-destructive">
                    <AlertTriangle className="h-7 w-7 text-destructive-foreground"/>
                </div>
                <h1 className="mt-8 text-2xl font-bold text-foreground md:text-3xl">
                    เกิดข้อผิดพลาดในการโหลดข้อมูล
                </h1>
                <p className="mt-3 max-w-md text-muted-foreground">
                    ไม่สามารถโหลดข้อมูลโปรไฟล์หรือหอพักได้ กรุณาลองใหม่อีกครั้ง
                    หากยังพบปัญหากรุณาแจ้งผู้ดูแลระบบ{traceId ? ` พร้อมรหัส: ${traceId}` : ""}
                </p>
                <Button asChild className="mt-8">
                    <Link href="/">ลองใหม่</Link>
                </Button>
            </div>
        )
    }

    const profile = {
        firstName: profileRes.firstName,
        lastName: profileRes.lastName,
        email: profileRes.email,
        phone: profileRes.phone,
        avatarUrl: profileRes.avatarUrl,
        avatarPath: profileRes.avatarPath,
        avatarBucket: profileRes.avatarBucket,
    }
    const workSpace = {
        id: workSpaceRes.id,
        name: workSpaceRes.name,
        description: workSpaceRes.description,
        logoUrl: workSpaceRes.logoUrl,
        logoPath: workSpaceRes.logoPath,
        logoBucket: workSpaceRes.logoBucket,
        address: workSpaceRes.address,
        mobile: workSpaceRes.mobile,
        phone: workSpaceRes.phone,
        setupCompletedAt: workSpaceRes.setupCompletedAt,
    }
    // checklist ใช้ตัดสินใจ chrome ด้วย (DashboardShell ปกติ vs OnboardingShell ไม่มี sidebar/topbar ระหว่าง
    // บังคับตั้งค่า) — ถ้า error ไม่ทำให้ทั้งหน้า error เหมือน profile/workSpace ด้านบน แค่ fail-open ปล่อย
    // เป็น DashboardShell ตามปกติ (เหมือนตั้งค่าครบแล้ว) กันไม่ให้ network/DB พังชั่วคราวล็อกผู้ใช้ไว้ในโหมด
    // onboarding โดยไม่จำเป็น (ดู docs/feature/settings/force-setting-first-time.md)
    const checklist = isResponseError(checklistRes) ? null : checklistRes
    const isSetupComplete = checklist === null || isOnboardingComplete(checklist)
    // เมนูเป็นแค่ chrome การนำทาง ไม่ใช่ข้อมูลสำคัญ — error ก็ fail-open เป็น [] เหมือน checklist ด้านบน
    // แทนที่จะพังทั้งหน้า (ผู้ใช้ยังใช้งานต่อได้ แค่ไม่เห็นเมนูที่มาจาก Menu table ชั่วคราว)
    const menuItems = isResponseError(menuRes) ? [] : menuRes
    // permission-aware UI เป็นแค่ UX polish (server action ยัง enforce requiredPermission จริงอยู่แล้ว) —
    // error ก็ fail-open เป็น [] เหมือนกัน ผลคือปุ่มที่ gate ไว้ถูกซ่อนหมดชั่วคราว ซึ่งเป็นค่า default ที่ปลอดภัย
    const permissions = isResponseError(permissionRes) ? [] : permissionRes
    // หลังตั้งค่าเพิ่งครบ ไปหน้าตั้งค่าที่ role เปิดได้ — กติกาเดียวกับ /settings (S2a M1/L2) จาก permission ที่อ่านสดด้านบน
    const completeHref = settingsHomeFor(permissions)

    // banner แจ้งหมดอายุ/trial ใกล้หมดเป็นแค่ข้อมูลเสริม (backend gate บล็อกจริงอยู่แล้ว) — error ก็ fail-open เป็น
    // ไม่แสดง banner เหมือน menu/permission ด้านบน ดู docs/feature/tenant/expired-notice-banner.md
    const tenantNotice = isResponseError(tenantRes) ? null : tenantRes.notice

    if (!isSetupComplete) {
        return (
            <>
                {/* tab อื่นสลับหอพัก → บล็อกหน้านี้จนกว่าจะโหลดใหม่ ดู docs/fix/workspace/multi-tab-workspace-guard.md */}
                <WorkspaceTabGuard workSpaceId={workSpace.id}/>
                <OnboardingCompleteRedirect isSetupComplete={false} completeHref={completeHref}/>
                <OnboardingShell profile={profile} workSpace={workSpace} checklist={checklist} permissions={permissions}
                                 tenantNotice={tenantNotice}>
                    {children}
                </OnboardingShell>
            </>
        )
    }

    return (
        <>
            <WorkspaceTabGuard workSpaceId={workSpace.id}/>
            <OnboardingCompleteRedirect isSetupComplete={true} completeHref={completeHref}/>
            <DashboardShell
                profile={profile}
                workSpace={workSpace}
                checklist={checklist}
                menuItems={menuItems}
                permissions={permissions}
                tenantNotice={tenantNotice}
                appVersion={readAppVersion().label}
            >
                {children}
            </DashboardShell>
        </>
    )
}
