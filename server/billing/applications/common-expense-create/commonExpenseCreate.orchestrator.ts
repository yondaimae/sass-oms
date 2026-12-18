import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {ICommonExpenseSettingRepository} from "@/server/billing/domain/repositories/commonExpenseSetting.repository";
import {CommonExpenseEntity} from "@/server/billing/domain/entities/commonExpense.entity";
import {CommonExpenseCommand} from "@/server/billing/applications/dto/commonExpense.dto";
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {CommonExpenseNameExistError} from "@/server/billing/domain/errors/billing.error";

export class CommonExpenseCreateOrchestrator {
    constructor(
        private readonly commonExpenseRepository: ICommonExpenseRepository,
        private readonly commonExpenseSettingRepository: ICommonExpenseSettingRepository,
    ) {
    }

    public async execute(command: CommonExpenseCommand): Promise<CommonExpenseEntity | null> {
        const nameExist = await this.commonExpenseRepository.findByName(command.name, command.workSpaceId as string);
        if (nameExist) {
            throw new CommonExpenseNameExistError();
        }

        // isActive ใช้ค่าที่ผู้ใช้เลือกในฟอร์ม (business toggle) ไม่บังคับ true — reason/referenceId เท่านั้นที่ระบบตั้งเอง
        const entity = CommonExpenseEntity.create({
            ...command,
            reason: REASON_INITIAL,
            referenceId: null,
        });
        const result = await this.commonExpenseRepository.create(entity);
        if (!result) {
            throw new Error('Failed to create common expense');
        }
        // APP-04a — มีรายการแล้ว = เก็บค่าส่วนกลาง (เลิกสถานะ "ไม่เก็บ" ที่อาจตั้งไว้ตอนตั้งค่าครั้งแรก)
        await this.commonExpenseSettingRepository.setNotCollected(command.workSpaceId as string, false);
        return result;
    }
}
