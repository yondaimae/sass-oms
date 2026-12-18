'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {SpecialChargeCommand, SpecialChargeSchema} from "@/server/billing/applications/dto/specialCharge.dto";
import {specialChargeContainer} from "@/server/billing/di/specialCharge.container";
import {roundMoney} from "@/server/share/libs/money";

export const specialChargeCreateAction = async (command: SpecialChargeCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const amount = roundMoney(command.amount, 2);
            const newCommand = await SpecialChargeSchema.parseAsync({...command, workSpaceId, amount});
            const {specialChargeCreateUseCase} = specialChargeContainer();
            await specialChargeCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/special-charge");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
