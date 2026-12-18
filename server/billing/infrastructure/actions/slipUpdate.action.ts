'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {SlipUpdateCommand, SlipUpdateSchema} from "@/server/billing/applications/dto/slip.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {slipContainer} from "@/server/billing/di/slip.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {SlipProps} from "@/server/billing/domain/entities/slip.entity";

export const slipUpdateAction = async (command: SlipUpdateCommand) => {
    return withTrace(
        async (traceId): Promise<SlipProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const newCommand = await SlipUpdateSchema.parseAsync({...command, workSpaceId});
            const {slipUpdateUseCase} = slipContainer();
            const result = await slipUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/billing");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
