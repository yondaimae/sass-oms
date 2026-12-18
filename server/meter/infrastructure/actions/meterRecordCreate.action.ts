'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {MeterRecordCommand, MeterRecordSchema} from "@/server/meter/applications/dto/meterRecord.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";
import {z} from "zod";
import {ResponseError} from "@/server/share/dto/share.dto";

export const meterRecordCreateAction = async (commands: MeterRecordCommand[]): Promise<void | ResponseError> => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_meter');
            const newCommands = await z.array(MeterRecordSchema).parseAsync(commands);
            const {meterRecordCreateUseCase} = meterRecordContainer();
            await meterRecordCreateUseCase.handle(newCommands, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/meter/meter-record");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
