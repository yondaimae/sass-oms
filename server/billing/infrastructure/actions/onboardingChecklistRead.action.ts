'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {onboardingChecklistContainer} from "@/server/billing/di/onboardingChecklist.container";

export const onboardingChecklistReadAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId);
            const {onboardingChecklistReadUseCase} = onboardingChecklistContainer();
            return await onboardingChecklistReadUseCase.handle(workSpaceId, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
