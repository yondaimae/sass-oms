'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {ProfileUpdateCommand, ProfileUpdateSchema} from "@/server/users/applications/dto/profile.dto";
import {userContainer} from "@/server/users/di/user.container";

export const profileUpdateAction = async (command: ProfileUpdateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await ProfileUpdateSchema.parseAsync({...command, profileId: actorId});
            const {profileUpdateUseCase} = userContainer();
            await profileUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/profile");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
