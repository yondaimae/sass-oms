'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";

export const workSpaceSetupCompleteAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, actorId, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const {workSpaceSetupCompleteUseCase} = workSpaceContainer();
            await workSpaceSetupCompleteUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
