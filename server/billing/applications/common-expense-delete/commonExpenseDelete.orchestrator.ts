import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {CommonExpenseEntity} from "@/server/billing/domain/entities/commonExpense.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class CommonExpenseDeleteOrchestrator {
    constructor(
        private readonly commonExpenseRepository: ICommonExpenseRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string): Promise<CommonExpenseEntity | null> {
        const result = await this.commonExpenseRepository.softDelete(command, workSpaceId);
        if (!result) {
            throw new Error('Failed to delete common expense');
        }
        return result;
    }
}
