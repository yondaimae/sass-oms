'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {WorkSpaceManageUpdateCommand, WorkSpaceManageUpdateSchema} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";

export const workspaceUpdateAction = async (command: WorkSpaceManageUpdateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_workspace');
            const newCommand = await WorkSpaceManageUpdateSchema.parseAsync({...command, workSpaceId});
            const {workSpaceUpdateUseCase} = workSpaceContainer();
            await workSpaceUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/workspaces");
            revalidatePath("/settings/information");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
