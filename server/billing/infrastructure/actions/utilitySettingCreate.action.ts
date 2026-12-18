'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {UtilitySettingCommand, UtilitySettingSchema} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";

export const utilitySettingCreateAction = async (command: UtilitySettingCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const newCommand = await UtilitySettingSchema.parseAsync({...command, workSpaceId});
            const {utilitySettingCreateUseCase} = utilitySettingContainer();
            await utilitySettingCreateUseCase.handle(newCommand, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/utility-setting");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
