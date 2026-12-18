'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {dashboardAttentionContainer} from "@/server/billing/di/dashboardAttention.container";

export const dashboardAttentionReadAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_dashboard');
            const {dashboardAttentionReadUseCase} = dashboardAttentionContainer();
            return await dashboardAttentionReadUseCase.handle(workSpaceId, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
