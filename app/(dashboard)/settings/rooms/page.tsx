import {redirect} from "next/navigation";
import {onboardingChecklistReadAction} from "@/server/billing/infrastructure/actions/onboardingChecklistRead.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {SettingsRoomsPageClient} from "./settings-rooms-page-client";

// APP-20 — วิซาร์ดสร้างหลายห้องเปิดได้เฉพาะหอที่ยังไม่มีห้อง (ขั้นสุดท้ายของการตั้งค่าครั้งแรก) มีห้องแล้วไปเพิ่มทีละห้องที่ /rooms
// ค่านี้ใช้แค่เลือกหน้าที่แสดง (cache ได้) — ด่านจริงคือ RoomBatchCreateOrchestrator ที่อ่านสดทุกครั้ง
// อ่านไม่สำเร็จ = fail-open แสดงวิซาร์ด เหมือน settings/layout.tsx (action ยังกันอยู่)
// ดู docs/feature/launch/phase1-sales-launch.md § 5
export default async function SettingsRoomsPage() {
    const checklist = await onboardingChecklistReadAction();
    if (!isResponseError(checklist) && checklist.hasRoom) {
        redirect("/rooms");
    }
    return <SettingsRoomsPageClient/>;
}
