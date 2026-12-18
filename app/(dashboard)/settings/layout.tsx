import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {isOnboardingComplete} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import ForcedSetupChecklist from "@/components/settings/forced-setup-checklist";

// ไม่บล็อกหน้าไหนใน /settings เอง (ทุกหน้าเข้าได้เสมอ) แค่แสดง checklist บังคับเสริมด้านข้างตอนยังตั้งค่า
// ไม่ครบ — ตัดสินใจแล้วว่า /settings ที่ไม่ใช่ required page ก็เข้าได้เสมอ (ดู
// docs/feature/settings/force-setting-first-time.md) — ลิงก์ "จัดการพื้นที่ทำงานทั้งหมด" ย้ายไป OnboardingShell แล้ว (K17)
export default async function SettingsLayout({children}: { children: React.ReactNode }) {
    const checklist = await onboardingChecklistReadAction();
    // fail-open: อ่าน checklist ไม่ได้ (error) ก็ไม่บังคับแสดง chrome เพิ่ม เหมือนตอนตั้งค่าครบแล้ว
    if (isResponseError(checklist) || isOnboardingComplete(checklist)) {
        return <>{children}</>;
    }

    return (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr] lg:items-start">
            <ForcedSetupChecklist checklist={checklist}/>
            <div>{children}</div>
        </div>
    );
}
