'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// หน้าตั้งค่าเตือนหลังบันทึกว่าบิลร่างยังใช้ค่าเดิม — ไม่ gate permission เพราะเรียกจากหลายหน้า (settings / rooms)
// ที่ permission ไม่เท่ากัน ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule I
export const invoiceDraftExistsAction = async () => {
    return withTrace(
        async (traceId): Promise<boolean | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const {invoiceDraftExistsUseCase} = invoiceContainer();
            return invoiceDraftExistsUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
