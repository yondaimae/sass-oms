'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {WorkSpaceProfileUpdateCommand, WorkSpaceProfileUpdateSchema} from "@/server/tenant/applications/dto/workSpace.dto";
import {workSpaceContainer} from "@/server/tenant/di/workSpace.container";

export const workSpaceProfileUpdateAction = async (command: WorkSpaceProfileUpdateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const newCommand = await WorkSpaceProfileUpdateSchema.parseAsync({...command, workSpaceId});
            const {workSpaceProfileUpdateUseCase} = workSpaceContainer();
            await workSpaceProfileUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/information");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
