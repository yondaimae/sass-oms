import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {CommonExpenseEntity} from "@/server/billing/domain/entities/commonExpense.entity";
import {CommonExpenseCommand} from "@/server/billing/applications/dto/commonExpense.dto";
import {CommonExpenseNameExistError} from "@/server/billing/domain/errors/billing.error";

export class CommonExpenseUpdateOrchestrator {
    constructor(
        private readonly commonExpenseRepository: ICommonExpenseRepository,
    ) {
    }

    public async execute(command: CommonExpenseCommand): Promise<CommonExpenseEntity | null> {
        const nameExist = await this.commonExpenseRepository.findByName(command.name, command.workSpaceId as string, command.id);
        if (nameExist) {
            throw new CommonExpenseNameExistError();
        }

        const entity = CommonExpenseEntity.create(command);
        const result = await this.commonExpenseRepository.update(entity);
        if (!result) {
            throw new Error('Failed to update common expense');
        }
        return result;
    }
}
