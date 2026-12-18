import {CommonExpenseEntity} from "@/server/billing/domain/entities/commonExpense.entity";
import {
    IResponseListCommonExpense,
    RequestListCommonExpenseCommand
} from "@/server/billing/applications/dto/commonExpense.dto";

export interface ICommonExpenseRepository {
    create(data: CommonExpenseEntity): Promise<CommonExpenseEntity | null>;

    findByName(name: string, workSpaceId: string, excludeId?: string): Promise<CommonExpenseEntity | null>;

    list(request: RequestListCommonExpenseCommand): Promise<IResponseListCommonExpense>

    update(command: CommonExpenseEntity): Promise<CommonExpenseEntity | null>

    softDelete(id: string, workSpaceId: string): Promise<CommonExpenseEntity | null>

    existsByWorkSpaceId(workSpaceId: string): Promise<boolean>
}
