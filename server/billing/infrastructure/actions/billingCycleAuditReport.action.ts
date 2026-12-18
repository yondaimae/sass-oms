'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    BillingCycleAuditReportFilterSchema
} from "@/server/billing/applications/dto/billingCycleAuditReport.dto";
import {billingCycleAuditReportContainer} from "@/server/billing/di/billingCycleAuditReport.container";

export const billingCycleAuditReportAction = async (command: { month: number; year: number }) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await BillingCycleAuditReportFilterSchema.parseAsync({...command, workSpaceId});
            const {billingCycleAuditReportUseCase} = billingCycleAuditReportContainer();
            return await billingCycleAuditReportUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
