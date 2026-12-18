import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {BillingConfigEntity} from "@/server/billing/domain/entities/billingConfig.entity";
import {BillingConfigCommand} from "@/server/billing/applications/dto/billingConfig.dto";
import {BillingConfigExistError} from "@/server/billing/domain/errors/billingConfig.errors";

export class BillingConfigCreateOrchestrator {
    constructor(
        private readonly billingConfigRepository: IBillingConfigRepository,
    ) {
    }

    public async execute(command: BillingConfigCommand): Promise<BillingConfigEntity> {
        const exist = await this.billingConfigRepository.findWorkSpaceExist(command.workSpaceId as string);
        if (exist) {
            throw new BillingConfigExistError();
        }

        const entity = BillingConfigEntity.create(command);
        const result = await this.billingConfigRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create billing config');
        }
        return result;
    }
}
