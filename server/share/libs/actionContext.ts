// server/share/libs/actionContext.ts
import "server-only";

import {cookies} from "next/headers";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";
import {authorizedHelper} from "@/server/auth/di/authorize.container";
import {setAuditContext} from "@/server/share/libs/traceContext";
import {ACTIVE_WORKSPACE_COOKIE_NAME} from "@/server/share/libs/activeWorkspaceCookie";

export async function getAuthorizedActionContext(traceId: string, requiredPermission?: string) {
    const {ip, userAgent} = await getRequestMeta();
    const cookieStore = await cookies();
    const supabaseServer = await getSupabaseServer(cookieStore);
    // active workspace cookie ที่ workspace switcher ตั้งไว้ — ไม่มี/เพี้ยน/ชี้ไป workspace ที่ไม่ใช่สมาชิก
    // แล้ว ให้ AuthorizeOrchestrator fallback เป็น findFirst เอง (ดู docs/feature/workspaces/workspace-switcher.md)
    const activeWorkspaceId = cookieStore.get(ACTIVE_WORKSPACE_COOKIE_NAME)?.value;
    const {id: actorId, workSpaceId, roleId, tenantId} = await authorizedHelper(supabaseServer, traceId, requiredPermission, activeWorkspaceId);

    setAuditContext({ip, userAgent, actorId, workSpaceId, tenantId});

    // tenantId ของ workspace ที่ active (phase 2) — action ส่งต่อเข้า command ตรงๆ แบบเดียวกับ workSpaceId
    return {ip, userAgent, workSpaceId, actorId, roleId, tenantId, supabaseServer};
}

