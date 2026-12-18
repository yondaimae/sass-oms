'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListAdjustmentCommand,
    RequestListAdjustmentSchema
} from "@/server/billing/applications/dto/adjustment.dto";
import {adjustmentContainer} from "@/server/billing/di/adjustment.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const adjustmentListAction = async (command: ClientListRequest<RequestListAdjustmentCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListAdjustmentSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {adjustmentListUseCase} = adjustmentContainer();
            return await adjustmentListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
