import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {PaymentMethodEntity} from "@/server/billing/domain/entities/paymentMethod.entity";
import {PaymentMethodCommand} from "@/server/billing/applications/dto/paymentMethod.dto";
import {PaymentMethodLimitExceededError, PaymentMethodSaveError} from "@/server/billing/domain/errors/billing.error";
import {toChannelProps} from "@/server/billing/domain/services/paymentMethodChannel.service";

export const MAX_PAYMENT_METHODS_PER_WORKSPACE = 2;

export class PaymentMethodCreateOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
    ) {
    }

    public async execute(command: PaymentMethodCommand): Promise<PaymentMethodEntity> {
        const total = await this.paymentMethodRepository.countByWorkSpaceId(command.workSpaceId!);
        if (total >= MAX_PAYMENT_METHODS_PER_WORKSPACE) {
            throw new PaymentMethodLimitExceededError();
        }

        const entity = PaymentMethodEntity.create(toChannelProps(command));
        const result = await this.paymentMethodRepository.create(entity);
        if (!result) {
            throw new PaymentMethodSaveError();
        }
        return result;
    }
}
