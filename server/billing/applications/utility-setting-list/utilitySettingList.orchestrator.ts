import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {
    IResponseListUtilitySetting,
    RequestListUtilitySettingCommand
} from "@/server/billing/applications/dto/utilitySetting.dto";

export class UtilitySettingListOrchestrator {
    constructor(
        private readonly utilitySettingRepository: IUtilitySettingRepository,
    ) {
    }

    public async execute(command: RequestListUtilitySettingCommand): Promise<IResponseListUtilitySetting> {
        const list = await this.utilitySettingRepository.list(command);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }
        const data = list.data.map((item) => ({
            id: item.id,
            workSpaceId: item.workSpaceId,
            type: item.type,
            unitPrice: item.unitPrice,
            isActive: item.isActive,
            effectiveFromCycle: item.effectiveFromCycle ?? null,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            deletedAt: item.deletedAt,
        }));
        return {
            data,
            total: list.total,
        };
    }
}
