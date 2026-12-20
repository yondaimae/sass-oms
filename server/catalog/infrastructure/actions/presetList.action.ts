'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {IResponsePresetPage} from "@/server/catalog/applications/dto/preset.dto";

// B3 — สูตรของร้าน + ตัวเลือกของตัวแก้สูตร (หน้า /settings/presets) — สิทธิ์ view_preset ตัวเดียว ไม่ต้องมี view_product/view_pack_type
export const presetListAction = async () => {
    return withTrace(
        async (traceId): Promise<IResponsePresetPage | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_preset');
            const {presetListUseCase} = catalogContainer();
            return await presetListUseCase.handle({workSpaceId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
