import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {UtilitySettingType} from "@/server/billing/domain/entities/utilitySetting.entity";

export interface UtilitySettingFindForCycleCommand {
    workSpaceId: string;
    type: UtilitySettingType;
    cycleMonth: number;
    cycleYear: number;
}

// อัตราของเดือนนั้น (อัตรามีเดือนที่เริ่มมีผล) — meter ใช้คิดราคาเลขตามเดือนของเลข ดู docs/fix/billing/rate-change-flow.md Rule B
export class UtilitySettingFindForCycleOrchestrator {
    constructor(private readonly utilitySettingRepository: IUtilitySettingRepository) {
    }

    execute(command: UtilitySettingFindForCycleCommand) {
        return this.utilitySettingRepository.findForCycle(command.workSpaceId, command.type, command.cycleMonth, command.cycleYear);
    }
}
