import {ISlipRepository} from "@/server/billing/domain/repositories/slip.repository";
import {ISlipStorageRepository} from "@/server/billing/domain/contracts/slipStorage.repository";
import {SlipEntity} from "@/server/billing/domain/entities/slip.entity";
import {SlipNotFoundError} from "@/server/billing/domain/errors/billing.error";

export class SlipDeleteOrchestrator {
    constructor(
        private readonly slipRepository: ISlipRepository,
        private readonly storageRepository: ISlipStorageRepository,
    ) {}

    public async execute(id: string, workSpaceId: string): Promise<SlipEntity> {
        const result = await this.slipRepository.softDelete(id, workSpaceId);
        if (!result) throw new SlipNotFoundError();
        await this.storageRepository.delete(result.slipUrl, 'slips').catch(() => {});
        return result;
    }
}
