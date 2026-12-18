'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {BillingConfigCommand, BillingConfigSchema} from "@/server/billing/applications/dto/billingConfig.dto";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";

export const billingConfigCreateAction = async (command: BillingConfigCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const newCommand = await BillingConfigSchema.parseAsync({...command, workSpaceId});
            const {billingConfigCreateUseCase} = BillingConfigContainer();
            await billingConfigCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/billing-config");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
