'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {UtilitySettingUpdateCommand, UtilitySettingUpdateSchema} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";

export const utilitySettingUpdateAction = async (command: UtilitySettingUpdateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const newCommand = await UtilitySettingUpdateSchema.parseAsync({...command, workSpaceId});
            const {utilitySettingUpdateUseCase} = utilitySettingContainer();
            await utilitySettingUpdateUseCase.handle(newCommand, workSpaceId, actorId, traceId, {ip, userAgent});
            // เลขมิเตอร์ของเดือนล่าสุดอาจถูกคิดราคาใหม่ — บิลร่างที่ใช้เลขเดิมกลายเป็นบิลเก่า
            revalidatePath("/meter-record");
            revalidatePath("/billing");
            revalidatePath("/settings/utility-setting");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
