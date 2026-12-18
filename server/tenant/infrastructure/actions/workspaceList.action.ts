'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponseWorkSpaceList} from "@/server/tenant/applications/dto/workSpaceManage.dto";

export const workspaceListAction = async () => {
    return withTrace(
        async (traceId): Promise<IResponseWorkSpaceList | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_workspace');
            const {workSpaceListUseCase} = workSpaceContainer();
            return workSpaceListUseCase.handle({workSpaceId, actorProfileId: actorId}, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
