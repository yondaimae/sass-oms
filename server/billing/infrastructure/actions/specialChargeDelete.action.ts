'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {specialChargeContainer} from "@/server/billing/di/specialCharge.container";

export const specialChargeDeleteAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_setting');
            const id = await DeleteIdSchema.parseAsync(command);
            const {specialChargeDeleteUseCase} = specialChargeContainer();
            await specialChargeDeleteUseCase.handle(id, workSpaceId, traceId, {ip, userAgent});
            revalidatePath("/settings/special-charge");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
