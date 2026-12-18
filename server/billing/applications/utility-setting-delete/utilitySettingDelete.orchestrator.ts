import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {UtilitySettingEntity} from "@/server/billing/domain/entities/utilitySetting.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class UtilitySettingDeleteOrchestrator {
    constructor(
        private readonly utilitySettingRepository: IUtilitySettingRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<UtilitySettingEntity | null> {
        const result = await this.utilitySettingRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete utility setting');
        }
        return result;
    }
}
