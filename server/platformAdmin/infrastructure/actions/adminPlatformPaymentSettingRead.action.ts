'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {platformAdminContainer} from "@/server/platformAdmin/di/platformAdmin.container";
import {PlatformPaymentSetting} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

// APP-01 — หน้าแอดมิน /admin/payment-settings (docs/feature/launch/phase1-sales-launch.md § 2)
export const adminPlatformPaymentSettingReadAction = async () => {
    return withTrace(
        async (traceId): Promise<{ setting: PlatformPaymentSetting | null } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const {platformPaymentSettingReadUseCase} = platformAdminContainer();
            return {setting: await platformPaymentSettingReadUseCase.handle(traceId, {ip, userAgent, actorId})};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
