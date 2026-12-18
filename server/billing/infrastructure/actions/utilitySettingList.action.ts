'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListUtilitySettingCommand,
    RequestListUtilitySettingSchema
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const utilitySettingListAction = async (command: ClientListRequest<RequestListUtilitySettingCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListUtilitySettingSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {utilitySettingListUseCase} = utilitySettingContainer();
            return await utilitySettingListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
