// server/share/libs/adminActionContext.ts
import "server-only";

import {cookies} from "next/headers";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";
import {setAuditContext} from "@/server/share/libs/traceContext";
import {platformAdminContainer} from "@/server/platformAdmin/di/platformAdmin.container";
import {NotPlatformAdminError} from "@/server/platformAdmin/domain/errors/platformAdmin.error";

// คู่ขนานของ getAuthorizedActionContext() สำหรับ action ฝั่ง platform admin — ตั้งใจ **ไม่** resolve workspace/membership/
// role เลย (admin ไม่ได้สังกัด workspace ใด) ตัดสินแค่ว่า user ที่ login อยู่เป็นแถวใน PlatformAdmin หรือไม่
// ดู docs/feature/tenant/plan-purchase-admin-confirmation.md
export async function getPlatformAdminContext(traceId: string) {
    const {ip, userAgent} = await getRequestMeta();
    const cookieStore = await cookies();
    const supabaseServer = await getSupabaseServer(cookieStore);
    const {data} = await supabaseServer.auth.getUser();
    const user = data?.user;
    if (!user) {
        throw new NotPlatformAdminError();
    }

    const {platformAdminCheckUseCase} = platformAdminContainer();
    await platformAdminCheckUseCase.handle(user.id, traceId);

    setAuditContext({ip, userAgent, actorId: user.id});

    return {ip, userAgent, actorId: user.id, supabaseServer};
}

// "ผู้ใช้ที่ login อยู่เป็น platform admin ไหม" แบบ boolean ไม่ throw (ไม่ login = false) — ไว้ให้ UI นำทาง ไม่ใช่ guard
export async function resolvePlatformAdminStatus(traceId: string): Promise<boolean> {
    const cookieStore = await cookies();
    const supabaseServer = await getSupabaseServer(cookieStore);
    const {data} = await supabaseServer.auth.getUser();
    const user = data?.user;
    if (!user) {
        return false;
    }

    const {platformAdminStatusUseCase} = platformAdminContainer();
    return platformAdminStatusUseCase.handle(user.id, traceId);
}
