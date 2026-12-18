'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {TenantPlanPurchaseCommand, TenantPlanPurchaseSchema} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// APP-18: ยืนยันราคา = ออกใบสั่งซื้อ "รอชำระ" (แผนของ tenant ยังไม่เปลี่ยนจนกว่าแอดมินจะ approve) — แนบสลิปที่หน้าใบ
// ดู docs/feature/launch/phase1-sales-launch.md § 3
export const tenantPlanPurchaseAction = async (command: TenantPlanPurchaseCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string; orderNo: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId, tenantId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseUseCase} = tenantContainer();
            const result = await tenantPlanPurchaseUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, tenantId, planId: newCommand.planId, actorId: actorId as string},
                traceId,
                {ip, userAgent, actorId},
            );
            // layout ต้อง re-run ด้วย — banner/notice สถานะการซื้ออยู่ใน layout ของ (dashboard)
            revalidatePath("/", "layout");
            return {id: result.id, orderNo: result.orderNo};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
