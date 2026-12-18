'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";

export const workSpaceProfileReadAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId);
            const {workSpaceProfileReadUseCase} = workSpaceContainer();
            return await workSpaceProfileReadUseCase.handle(workSpaceId, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
