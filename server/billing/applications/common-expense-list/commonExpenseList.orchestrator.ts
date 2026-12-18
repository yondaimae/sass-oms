import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {ICommonExpenseSettingRepository} from "@/server/billing/domain/repositories/commonExpenseSetting.repository";
import {
    IResponseListCommonExpense,
    RequestListCommonExpenseCommand
} from "@/server/billing/applications/dto/commonExpense.dto";

export class CommonExpenseListOrchestrator {
    constructor(
        private readonly commonExpenseRepository: ICommonExpenseRepository,
        private readonly commonExpenseSettingRepository: ICommonExpenseSettingRepository,
    ) {
    }

    public async execute(command: RequestListCommonExpenseCommand): Promise<IResponseListCommonExpense> {
        const [list, notCollected] = await Promise.all([
            this.commonExpenseRepository.list(command),
            this.commonExpenseSettingRepository.isNotCollected(command.filter.workSpaceId),
        ]);
        if (!list) {
            return {
                data: [],
                total: 0,
                notCollected,
            }
        }
        const data = list.data.map((item) => ({
            id: item.id,
            name: item.name,
            amount: item.amount,
            isActive: item.isActive,
            workspaceId: item.workSpaceId,
            method: item.method,
        }))
        return {
            data,
            total: list.total,
            notCollected,
        }
    }
}
