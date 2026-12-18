'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    RequestListMeterRecordCommand,
    RequestListMeterRecordSchema
} from "@/server/meter/applications/dto/meterRecord.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const meterRecordListAction = async (command: ClientListRequest<RequestListMeterRecordCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_meter');
            const newCommand = await RequestListMeterRecordSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {meterRecordListUseCase} = meterRecordContainer();
            return await meterRecordListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
