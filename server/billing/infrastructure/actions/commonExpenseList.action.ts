'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListCommonExpenseCommand,
    RequestListCommonExpenseSchema
} from "@/server/billing/applications/dto/commonExpense.dto";
import {commonExpenseContainer} from "@/server/billing/di/commonExpense.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const commonExpenseListAction = async (command: ClientListRequest<RequestListCommonExpenseCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newRequest = await RequestListCommonExpenseSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId: workSpaceId
                }
            });
            const {commonExpenseListUseCase} = commonExpenseContainer()
            return await commonExpenseListUseCase.handle(newRequest, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};

