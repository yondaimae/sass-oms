'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    UtilityRateChangePreview,
    UtilityRateChangePreviewCommand,
    UtilityRateChangePreviewSchema,
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// ข้อมูลของ dialog เดือนที่เริ่มใช้ — null = ยังไม่มีเลขมิเตอร์ บันทึกได้เลย (docs/fix/billing/rate-change-flow.md Rule C)
export const utilityRateChangePreviewAction = async (command: UtilityRateChangePreviewCommand): Promise<UtilityRateChangePreview | null | ResponseError> => {
    return withTrace(
        async (traceId): Promise<UtilityRateChangePreview | null | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const {type, unitPrice} = await UtilityRateChangePreviewSchema.parseAsync(command);
            const {utilityRateChangePreviewReadUseCase} = utilitySettingContainer();
            return utilityRateChangePreviewReadUseCase.handle({workSpaceId, type, unitPrice}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
