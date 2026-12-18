import {z} from "zod";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {BillingCycleEventProps} from "@/server/billing/domain/entities/billingCycleEvent.entity";

export const BillingCycleAuditReportFilterSchema = z.object({
    workSpaceId: z.string(),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000),
});
export type BillingCycleAuditReportCommand = z.infer<typeof BillingCycleAuditReportFilterSchema>;

export interface IResponseBillingCycleAuditReport {
    cycle: IResponseBillingCycle | null;
    events: BillingCycleEventProps[];
}
