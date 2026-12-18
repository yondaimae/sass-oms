'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {WorkSpaceManageDeleteCommand, WorkSpaceManageDeleteSchema} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";

export const workspaceDeleteAction = async (command: WorkSpaceManageDeleteCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_workspace');
            const newCommand = await WorkSpaceManageDeleteSchema.parseAsync({...command, workSpaceId});
            const {workSpaceDeleteUseCase} = workSpaceContainer();
            await workSpaceDeleteUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/workspaces");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
