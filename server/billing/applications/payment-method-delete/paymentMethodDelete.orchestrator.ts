import {WORKSPACE_BUCKET} from "@/server/share/constants/storageBuckets";
import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {IPaymentMethodStorageRepository} from "@/server/billing/domain/contracts/paymentMethodStorage.repository";
import {PaymentMethodEntity} from "@/server/billing/domain/entities/paymentMethod.entity";
import {PaymentMethodNotFoundError} from "@/server/billing/domain/errors/billing.error";

export class PaymentMethodDeleteOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly storageRepository: IPaymentMethodStorageRepository,
    ) {
    }

    public async execute(id: string, workSpaceId: string): Promise<PaymentMethodEntity> {
        const result = await this.paymentMethodRepository.softDelete(id, workSpaceId);
        if (!result) throw new PaymentMethodNotFoundError();

        if (result.qrImagePath) {
            await this.storageRepository.delete(result.qrImagePath, WORKSPACE_BUCKET).catch(() => {
            });
        }

        return result;
    }
}
