import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {IPaymentMethodStorageRepository} from "@/server/billing/domain/contracts/paymentMethodStorage.repository";
import {PaymentMethodEntity} from "@/server/billing/domain/entities/paymentMethod.entity";
import {PaymentMethodCommand} from "@/server/billing/applications/dto/paymentMethod.dto";
import {PaymentMethodNotFoundError, PaymentMethodSaveError} from "@/server/billing/domain/errors/billing.error";
import {isOwnedQrImagePath} from "@/server/billing/domain/services/paymentMethodQrImage.service";
import {toChannelProps} from "@/server/billing/domain/services/paymentMethodChannel.service";
import {WORKSPACE_BUCKET} from "@/server/share/constants/storageBuckets";

export class PaymentMethodUpdateOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly storageRepository: IPaymentMethodStorageRepository,
    ) {
    }

    public async execute(command: PaymentMethodCommand): Promise<PaymentMethodEntity> {
        const existing = await this.paymentMethodRepository.findById(command.id!, command.workSpaceId!);
        if (!existing) throw new PaymentMethodNotFoundError();

        const entity = PaymentMethodEntity.create(toChannelProps({...command, id: command.id}));
        const updated = await this.paymentMethodRepository.update(entity);
        if (!updated) throw new PaymentMethodSaveError();

        // รูป QR legacy เลิกใช้แล้ว (toChannelProps ล้างเป็น null) — ลบไฟล์เดิมเฉพาะที่อยู่ใน namespace ของ workspace นี้
        const legacyQrImagePath = existing.qrImagePath;
        if (legacyQrImagePath && isOwnedQrImagePath(legacyQrImagePath, command.workSpaceId!)) {
            await this.storageRepository.delete(legacyQrImagePath, WORKSPACE_BUCKET).catch(() => {
            });
        }

        return updated;
    }
}
