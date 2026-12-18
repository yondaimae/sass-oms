'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {CommonExpenseCommand, CommonExpenseSchema} from "@/server/billing/applications/dto/commonExpense.dto";
import {commonExpenseContainer} from "@/server/billing/di/commonExpense.container";
import {roundMoney} from "@/server/share/libs/money";

export const commonExpenseCreateAction = async (command: CommonExpenseCommand,) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'add_setting');
            const amount = roundMoney(command.amount, 2);
            const newCommand = await CommonExpenseSchema.parseAsync({
                ...command,
                workSpaceId: workSpaceId,
                amount: amount
            });
            const {commonExpenseCreateUseCase} = commonExpenseContainer()
            await commonExpenseCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/billing/common-expense")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};

