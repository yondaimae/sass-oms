'use server'
import {cookies} from "next/headers";
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ACTIVE_WORKSPACE_COOKIE_NAME} from "@/server/share/libs/activeWorkspaceCookie";
import {WorkspaceSwitchCommand, WorkspaceSwitchSchema} from "@/server/auth/applications/dto/workspaceSwitch.dto";
import {workspaceSwitchContainer} from "@/server/auth/di/authorize.container";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// ไม่ส่ง requiredPermission — เป็นสมาชิกของ workspace เป้าหมายก็สลับได้เลย ไม่ผูก feature permission ไหน
// (ดู docs/feature/workspaces/workspace-switcher.md ขอบเขต)
export const workspaceSwitchAction = async (command: WorkspaceSwitchCommand) => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await WorkspaceSwitchSchema.parseAsync(command);
            const {workspaceSwitchUseCase} = workspaceSwitchContainer();
            const result = await workspaceSwitchUseCase.handle(
                {profileId: actorId, workspaceId: newCommand.workspaceId}, traceId, {ip, userAgent},
            );

            const cookieStore = await cookies();
            cookieStore.set(ACTIVE_WORKSPACE_COOKIE_NAME, result.workspaceId, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
                maxAge: ONE_YEAR_SECONDS,
            });
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
