import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuthSupabaseRepository} from "@/server/auth/infrastructure/repositories/auth.supabase.repository";
import {profilePublicService} from "@/server/users/di/profilePublic.container";
import {membershipAccessPublicService} from "@/server/users/di/membershipAccessPublic.container";
import {AuthorizeOrchestrator} from "@/server/auth/applications/authorize/authorize.orchestrator";
import {AuthorizeUseCase} from "@/server/auth/applications/authorize/authorize.usecase";
import {supabaseAdmin} from "@/server/share/libs/supabase/admin";
import {createIsolatedSupabaseClient} from "@/server/share/libs/supabase/isolated";
import {SupabaseClient} from "@supabase/supabase-js";
import {
    WorkspaceSwitchOrchestrator
} from "@/server/auth/applications/workspace-switch/workspaceSwitch.orchestrator";
import {WorkspaceSwitchUseCase} from "@/server/auth/applications/workspace-switch/workspaceSwitch.usecase";
import {tenantExpiryPublicService} from "@/server/tenant/di/tenantExpiryPublic.container";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";

export const authorizedContainer = (supabaseServer: SupabaseClient) => {
    // Infrastructure Layer
    const logger = new WinstonLogger()
    const authRepository = new AuthSupabaseRepository(supabaseServer, supabaseAdmin, createIsolatedSupabaseClient);
    // Public Service ของ users/tenant (Cross-Domain DI) — read ของ authorization log สำเร็จที่ระดับ debug ไม่ลง AuditLog
    // ดู docs/fix/architecture/auth-cross-domain-public-services.md
    const profileRepository = profilePublicService();
    const memberShipRepository = membershipAccessPublicService();
    const tenantExpiryRepository = tenantExpiryPublicService();
    // Application Layer
    const authorizeOrchestrator = new AuthorizeOrchestrator(authRepository, profileRepository, memberShipRepository, tenantExpiryRepository, workSpacePublicService())
    const authorizedUseCase = new AuthorizeUseCase(authorizeOrchestrator, logger)
    return {authorizedUseCase}
}

export async function authorizedHelper(supabaseServer: SupabaseClient, traceId?: string, requiredPermission?: string, activeWorkspaceId?: string) {
    const {authorizedUseCase} = authorizedContainer(supabaseServer)
    return await authorizedUseCase.handle(traceId, requiredPermission, activeWorkspaceId)
}

// composition root ของ workspace switcher — ไม่ต้องการ supabaseServer เลย (แค่เช็ค membership ผ่าน Public Service ของ users)
export const workspaceSwitchContainer = () => {
    const logger = new WinstonLogger();
    const workspaceSwitchOrchestrator = new WorkspaceSwitchOrchestrator(membershipAccessPublicService());
    const workspaceSwitchUseCase = new WorkspaceSwitchUseCase(workspaceSwitchOrchestrator, logger);
    return {workspaceSwitchUseCase};
}
