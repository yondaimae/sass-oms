'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListSpecialChargeCommand,
    RequestListSpecialChargeSchema
} from "@/server/billing/applications/dto/specialCharge.dto";
import {specialChargeContainer} from "@/server/billing/di/specialCharge.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const specialChargeListAction = async (command: ClientListRequest<RequestListSpecialChargeCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListSpecialChargeSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {specialChargeListUseCase} = specialChargeContainer();
            return await specialChargeListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
