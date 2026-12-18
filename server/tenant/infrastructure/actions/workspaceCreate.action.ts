'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {WorkSpaceManageCreateCommand, WorkSpaceManageCreateSchema} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";
import {ResponseError} from "@/server/share/dto/share.dto";

export const workspaceCreateAction = async (command: WorkSpaceManageCreateCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_workspace');
            const newCommand = await WorkSpaceManageCreateSchema.parseAsync({...command, workSpaceId, actorId});
            const {workSpaceCreateUseCase} = workSpaceContainer();
            const result = await workSpaceCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/workspaces");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
