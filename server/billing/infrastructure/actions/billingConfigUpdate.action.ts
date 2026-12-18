'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {BillingConfigCommand, BillingConfigUpdateSchema} from "@/server/billing/applications/dto/billingConfig.dto";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";

export const billingConfigUpdateAction = async (command: BillingConfigCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const newCommand = await BillingConfigUpdateSchema.parseAsync({...command, workSpaceId});
            const {billingConfigUpdateUseCase} = BillingConfigContainer();
            await billingConfigUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/billing-config");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
