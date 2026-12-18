'use server'
import {cookies} from "next/headers";
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";
import {authContainer} from "@/server/auth/di/auth.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ACTIVE_WORKSPACE_COOKIE_NAME} from "@/server/share/libs/activeWorkspaceCookie";

// ออกจากระบบต้องการแค่ session — ไม่ผ่าน getAuthorizedActionContext เพราะผู้ใช้ที่ไม่เหลือหอพัก (หน้า /no-workspace) authorize ไม่ผ่าน
// เสมอ แล้วจะออกจากระบบไม่ได้ (session ค้าง + วนกลับ /no-workspace) — actorId ของ audit log อ่านจาก session ใน SignOutOrchestrator
// ดู docs/fix/auth/removed-member-signin.md
export const signOutAction = async () => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {signOutUseCase} = authContainer(supabaseServer);
            await signOutUseCase.handle(traceId, {ip, userAgent});
            // ล้าง active workspace cookie ตอน sign out — กัน "workspace ล่าสุด" รั่วข้าม account บนเครื่อง
            // ที่ใช้ร่วมกัน (defense in depth, AuthorizeOrchestrator เองก็ fallback ปลอดภัยอยู่แล้วถ้าไม่ล้าง)
            cookieStore.delete(ACTIVE_WORKSPACE_COOKIE_NAME);
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
