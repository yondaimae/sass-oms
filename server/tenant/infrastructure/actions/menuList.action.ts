'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {MenuTreeNode} from "@/server/tenant/domain/services/menuAccess.service";
import {ResponseError} from "@/server/share/dto/share.dto";

export const menuListAction = async () => {
    return withTrace(
        async (traceId): Promise<MenuTreeNode[] | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId, roleId} = await getAuthorizedActionContext(traceId);
            const {menuListUseCase} = tenantContainer();
            return await menuListUseCase.handle({workSpaceId, roleId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
