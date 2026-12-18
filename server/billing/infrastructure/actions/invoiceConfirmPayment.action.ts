'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {SlipCreateCommand, SlipCreateSchema} from "@/server/billing/applications/dto/slip.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {slipContainer} from "@/server/billing/di/slip.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {SLIP_BUCKET} from "@/server/share/constants/storageBuckets";
import {InvoiceConfirmPaymentResult} from "@/server/billing/applications/invoice-confirm-payment/invoiceConfirmPayment.orchestrator";

// ยืนยันการชำระรายห้อง: บิล PAID + บันทึกสลิปใน transaction เดียว — ยอดต้อง ≥ ยอดบิล
// change_billing เพราะเปลี่ยนสถานะบิล (เหมือน invoiceMarkPaidAction) — docs/fix/billing/confirm-payment-full-amount.md
export const invoiceConfirmPaymentAction = async (command: SlipCreateCommand) => {
    return withTrace(
        async (traceId): Promise<InvoiceConfirmPaymentResult | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const newCommand = await SlipCreateSchema.parseAsync({...command, workSpaceId});
            const {invoiceConfirmPaymentUseCase, storageRepository} = slipContainer();
            try {
                const result = await invoiceConfirmPaymentUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
                revalidatePath("/billing/invoice");
                return result;
            } catch (error) {
                // ไม่มีอะไรถูกบันทึก (rollback) — ลบไฟล์ที่อัปโหลดมาแล้วไม่ให้ค้าง
                await storageRepository.delete(newCommand.slipPath, SLIP_BUCKET).catch(() => {});
                throw error;
            }
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
