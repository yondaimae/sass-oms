'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponsePackType} from "@/server/catalog/applications/dto/packType.dto";

// B3 — รายการแพ็กของร้าน (หน้า /settings/pack-types — Server Component เรียกตรง)
export const packTypeListAction = async () => {
    return withTrace(
        async (traceId): Promise<IResponsePackType[] | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_pack_type');
            const {packTypeListUseCase} = catalogContainer();
            return await packTypeListUseCase.handle({workSpaceId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
