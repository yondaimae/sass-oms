'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {userRoleChangeSchema} from "@/server/users/applications/dto/userManagement.dto";
import {userContainer} from "@/server/users/di/user.container";
import {revalidatePath} from "next/cache";

export const userRoleChangeAction = async (command: { membershipId: string; roleId: string }) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_user');
            const newCommand = await userRoleChangeSchema.parseAsync({
                ...command, workSpaceId, actorProfileId: actorId,
            });
            const {userRoleChangeUseCase} = userContainer()
            await userRoleChangeUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/users")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
