import {redirect} from "next/navigation";
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action";
import {platformAdminStatusAction} from "@/server/platformAdmin/infrastructure/actions/platformAdminStatus.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {isOnboardingComplete} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action";
import {nextRequiredSettingsHref, settingsHomeFor} from "@/components/settings/settingsHome";

// บล็อกทุก route นอก /settings จนกว่าจะตั้งค่าที่จำเป็นครบ (ข้อมูลร้าน · สินค้าและตัวเลือก (B2) — B3 เพิ่มแพ็ก) — fail-open ถ้า checklist action error เพื่อไม่ให้ network/DB พังชั่วคราวล็อก
// ผู้ใช้ทั้งระบบ (ดู docs/feature/settings/force-setting-first-time.md)
//
// platform admin ไม่ควรเห็น route ใดๆ ใน (protected) เลย (ไม่ใช่แค่หน้าแรก) — เช็คก่อนอ่าน checklist เสมอ (ไม่ใช่แค่ตอน
// checklist ไม่ครบเหมือนเดิม) ทั้งเพื่อกัน route อื่นที่ไม่ใช่ "/" (เช่น /users, /workspaces) หลุดผ่าน และเพื่อให้ redirect เกิด
// ก่อน page ของ route นั้นเริ่ม query ข้อมูลหอพัก (เดิม redirect นี้อยู่ที่ app/(dashboard)/(protected)/page.tsx ทำให้
// เห็นแดชบอร์ดแว้บนึงก่อน redirect ค่อยเกิด เพราะต้อง query ข้อมูลหอพักให้เสร็จก่อน) — lookup พัง = ถือเป็นผู้ใช้ปกติ
// (บังคับ setup ตามเดิม) ดู docs/feature/tenant/plan-purchase-admin-confirmation.md
export default async function ProtectedLayout({children}: { children: React.ReactNode }) {
    const adminStatus = await platformAdminStatusAction();
    if (!isResponseError(adminStatus) && adminStatus.isPlatformAdmin) {
        redirect("/admin/plan-purchases");
    }

    const checklist = await onboardingChecklistReadAction();
    if (!isResponseError(checklist) && !isOnboardingComplete(checklist)) {
        // B1 — ไปหน้าที่ role เปิดได้จริง (เดิม /settings → /settings/information → OPERATOR ถูกส่งไป access-denied แล้ววนกลับ "/")
        // permission อ่านสดจาก DB เฉพาะตอน checklist ยังไม่ครบ (ห้าม cache — ตัดสินการนำทาง) · อ่านพัง = [] → หน้าโปรไฟล์
        // B2 — มีหน้าบังคับมากกว่า 1: ไปหน้าบังคับแรกที่ยังไม่ครบที่ role เปิดได้ · ไม่มี = หน้าที่ role เปิดได้ (settingsHomeFor)
        const permissionResult = await permissionListAction();
        const permissions = isResponseError(permissionResult) ? [] : permissionResult;
        redirect(nextRequiredSettingsHref(checklist, permissions) ?? settingsHomeFor(permissions));
    }
    return <>{children}</>;
}
