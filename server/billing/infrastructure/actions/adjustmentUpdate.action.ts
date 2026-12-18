'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {AdjustmentCommand, AdjustmentUpdateSchema} from "@/server/billing/applications/dto/adjustment.dto";
import {adjustmentContainer} from "@/server/billing/di/adjustment.container";
import {roundMoney} from "@/server/share/libs/money";

export const adjustmentUpdateAction = async (command: AdjustmentCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const amount = roundMoney(command.amount, 2);
            const newCommand = await AdjustmentUpdateSchema.parseAsync({...command, workSpaceId, amount});
            const {adjustmentUpdateUseCase} = adjustmentContainer();
            await adjustmentUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/adjustment");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
