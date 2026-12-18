'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {userListSchema} from "@/server/users/applications/dto/userManagement.dto";
import {userContainer} from "@/server/users/di/user.container";
import {MembershipWithProfile} from "@/server/users/domain/repositories/memberShip.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

export const userListAction = async () => {
    return withTrace(
        async (traceId): Promise<MembershipWithProfile[] | ResponseError> => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_user');
            const newCommand = await userListSchema.parseAsync({workSpaceId});
            const {userListUseCase} = userContainer()
            return await userListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
