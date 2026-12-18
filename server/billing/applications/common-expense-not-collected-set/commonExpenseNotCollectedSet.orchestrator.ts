import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {ICommonExpenseSettingRepository} from "@/server/billing/domain/repositories/commonExpenseSetting.repository";
import {CommonExpenseNotCollectedSetCommand} from "@/server/billing/applications/dto/commonExpense.dto";
import {CommonExpenseNotCollectedConflictError} from "@/server/billing/domain/errors/billing.error";

// APP-04a — หอที่ไม่เก็บค่าส่วนกลางผ่านขั้น 3 ของการตั้งค่าครั้งแรกได้โดยไม่ต้องสร้างรายการ 0 บาท
// ตั้งได้เฉพาะตอนไม่มีรายการเหลือ (ถ้ามีรายการอยู่ = กำกวมว่าจะเก็บหรือไม่) — เพิ่มรายการภายหลังจะล้างสถานะนี้เอง
// ดู docs/feature/launch/phase1-sales-launch.md § 7
export class CommonExpenseNotCollectedSetOrchestrator {
    constructor(
        private readonly commonExpenseRepository: ICommonExpenseRepository,
        private readonly commonExpenseSettingRepository: ICommonExpenseSettingRepository,
    ) {
    }

    async execute(command: CommonExpenseNotCollectedSetCommand): Promise<void> {
        if (await this.commonExpenseRepository.existsByWorkSpaceId(command.workSpaceId)) {
            throw new CommonExpenseNotCollectedConflictError();
        }
        await this.commonExpenseSettingRepository.setNotCollected(command.workSpaceId, true, command.actorId);
    }
}
