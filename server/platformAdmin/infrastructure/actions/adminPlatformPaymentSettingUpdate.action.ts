'use server'
import {revalidatePath} from "next/cache";
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {platformAdminContainer} from "@/server/platformAdmin/di/platformAdmin.container";
import {
    PlatformPaymentSettingUpdateInput,
    PlatformPaymentSettingUpdateSchema,
} from "@/server/platformAdmin/applications/dto/platformPaymentSetting.dto";
import {PlatformPaymentSettingField} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2
export const adminPlatformPaymentSettingUpdateAction = async (command: PlatformPaymentSettingUpdateInput) => {
    return withTrace(
        async (traceId): Promise<{ changedFields: PlatformPaymentSettingField[] } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await PlatformPaymentSettingUpdateSchema.parseAsync(command);
            const {platformPaymentSettingUpdateUseCase} = platformAdminContainer();
            const result = await platformPaymentSettingUpdateUseCase.handle({...newCommand, actorId}, traceId, {ip, userAgent, actorId});
            revalidatePath("/admin/payment-settings");
            // ลูกค้าเห็นช่องทางใหม่ทันทีในหน้าซื้อแผน (Rule B)
            revalidatePath("/settings/plan");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
