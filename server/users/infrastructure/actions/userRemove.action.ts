'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {userRemoveSchema} from "@/server/users/applications/dto/userManagement.dto";
import {userContainer} from "@/server/users/di/user.container";
import {revalidatePath} from "next/cache";

export const userRemoveAction = async (command: { membershipId: string }) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_user');
            const newCommand = await userRemoveSchema.parseAsync({
                ...command, workSpaceId, actorProfileId: actorId,
            });
            const {userRemoveUseCase} = userContainer()
            await userRemoveUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/users")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
