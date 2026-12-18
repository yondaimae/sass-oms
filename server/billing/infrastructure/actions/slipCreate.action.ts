'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {SlipCreateCommand, SlipCreateSchema} from "@/server/billing/applications/dto/slip.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {slipContainer} from "@/server/billing/di/slip.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {SlipProps} from "@/server/billing/domain/entities/slip.entity";
import {SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

export const slipCreateAction = async (command: SlipCreateCommand) => {
    return withTrace(
        async (traceId): Promise<SlipProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_billing');
            const newCommand = await SlipCreateSchema.parseAsync({...command, workSpaceId});
            const {slipCreateUseCase, storageRepository} = slipContainer();
            try {
                const result = await slipCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
                revalidatePath("/billing/invoice");
                return result;
            } catch (error) {
                await storageRepository.delete(newCommand.slipPath, SLIP_BUCKET).catch(() => {});
                throw error;
            }
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
