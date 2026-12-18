import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {UtilitySettingEntity} from "@/server/billing/domain/entities/utilitySetting.entity";
import {UtilitySettingCommand} from "@/server/billing/applications/dto/utilitySetting.dto";

import {UtilitySettingExistError} from "@/server/billing/domain/errors/utility.error";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";

export class UtilitySettingCreateOrchestrator {
    constructor(
        private readonly utilitySettingRepository: IUtilitySettingRepository,
    ) {
    }

    public async execute(command: UtilitySettingCommand, workSpaceId: string, actorId: string): Promise<UtilitySettingEntity | null> {
        // อัตราที่ปิดสวิตช์ไว้ก็ยังเป็นอัตราของประเภทนั้น (chain เดียวต่อประเภท — แก้ด้วยการแก้ไข ไม่ใช่เพิ่มใหม่)
        const existing = await this.utilitySettingRepository.findChainHead(workSpaceId, command.type);
        if (existing) {
            throw new UtilitySettingExistError();
        }

        // isActive ใช้ค่าที่ผู้ใช้เลือกในฟอร์ม (business toggle) ไม่บังคับ true — reason/referenceId เท่านั้นที่ระบบตั้งเอง
        const entity = UtilitySettingEntity.create({
            ...command,
            workSpaceId,
            reason: REASON_INITIAL,
            referenceId: null,
            // อัตราแรกของประเภทใช้ได้ตั้งแต่ต้น ดู docs/fix/billing/rate-change-flow.md
            effectiveFromCycle: null,
            actorId,
        });
        const result = await this.utilitySettingRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create utility setting');
        }
        return result;
    }
}
