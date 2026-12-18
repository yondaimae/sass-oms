'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    TenantPlanPurchaseSlipAttachCommand,
    TenantPlanPurchaseSlipAttachSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// APP-18 — แนบสลิปเข้าใบสั่งซื้อ → รอ platform admin ตรวจสอบ ดู docs/feature/launch/phase1-sales-launch.md § 3
export const tenantPlanPurchaseSlipAttachAction = async (command: TenantPlanPurchaseSlipAttachCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseSlipAttachSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseSlipAttachUseCase} = tenantContainer();
            // แนบไม่สำเร็จ → orchestrator ลบไฟล์ที่เพิ่งอัปโหลดเอง (เฉพาะ path ของผู้เรียกที่ไม่มีใบไหนอ้างถึง) — action ไม่ลบอะไรเอง
            const result = await tenantPlanPurchaseSlipAttachUseCase.handle(
                {
                    workSpaceId: newCommand.workSpaceId as string,
                    purchaseId: newCommand.purchaseId,
                    slipUrl: newCommand.slipPath,
                    note: newCommand.note,
                    actorId: actorId as string,
                },
                traceId,
                {ip, userAgent, actorId},
            );
            revalidatePath("/", "layout");
            return {id: result.id};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
