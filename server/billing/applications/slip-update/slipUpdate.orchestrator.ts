import {ISlipRepository, SlipProps} from "@/server/billing/domain/repositories/slip.repository";
import {ISlipStorageRepository} from "@/server/billing/domain/contracts/slipStorage.repository";
import {SlipUpdateCommand} from "@/server/billing/applications/dto/slip.dto";
import {PaymentAmountBelowTotalError, SlipNotFoundError, SlipPathInvalidError} from "@/server/billing/domain/errors/billing.error";
import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";
import {isBelowBillTotal} from "@/server/billing/domain/services/paymentAmount.policy";
import {isOwnedSlipPath} from "@/server/billing/domain/services/slipPath.service";
import {SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

export class SlipUpdateOrchestrator {
    constructor(
        private readonly slipRepository: ISlipRepository,
        private readonly storageRepository: ISlipStorageRepository,
        private readonly invoiceRepository: IInvoiceRepository,
    ) {
    }

    public async execute(command: SlipUpdateCommand): Promise<SlipProps> {
        const existing = await this.slipRepository.findById(command.id, command.workSpaceId!);
        if (!existing) throw new SlipNotFoundError();

        // Rule E — แทนที่สลิปลดยอดต่ำกว่ายอดบิลไม่ได้ (docs/fix/billing/confirm-payment-full-amount.md)
        if (command.amount !== undefined) {
            const invoice = await this.invoiceRepository.findById(existing.invoiceId, command.workSpaceId!);
            if (!invoice) throw new SlipNotFoundError();
            if (isBelowBillTotal(command.amount, invoice.grandTotal)) throw new PaymentAmountBelowTotalError();
        }

        const oldSlipPath = existing.slipUrl;
        if (command.slipPath && command.slipPath !== oldSlipPath && !isOwnedSlipPath(command.slipPath, command.workSpaceId!)) {
            throw new SlipPathInvalidError();
        }
        const updated = await this.slipRepository.update(command.id, command.workSpaceId!, {
            amount: command.amount,
            paymentDate: command.paymentDate,
            note: command.note,
            slipUrl: command.slipPath,
        });
        if (!updated) throw new SlipNotFoundError();

        if (command.slipPath && command.slipPath !== oldSlipPath) {
            await this.storageRepository.delete(oldSlipPath, SLIP_BUCKET).catch(() => {
            });
        }

        return updated.toJSON();
    }

    // ล้มเหลวแล้วลบไฟล์ที่เพิ่งอัปโหลดไม่ให้ค้าง — เฉพาะไฟล์ในโฟลเดอร์ของหอนี้ และไม่ใช่ไฟล์ที่สลิปยังใช้อยู่
    // (Rule H — docs/fix/billing/confirm-payment-full-amount.md)
    public async deleteSlip(command: SlipUpdateCommand): Promise<void> {
        const path = command.slipPath;
        if (!path || !isOwnedSlipPath(path, command.workSpaceId!)) return;
        const current = await this.slipRepository.findById(command.id, command.workSpaceId!).catch(() => null);
        if (current?.slipUrl === path) return;
        await this.storageRepository.delete(path, SLIP_BUCKET).catch(() => {
        });
    }
}
