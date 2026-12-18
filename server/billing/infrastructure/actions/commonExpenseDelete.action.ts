'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {commonExpenseContainer} from "@/server/billing/di/commonExpense.container";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";

export const commonExpenseDeleteAction = async (command: DeleteIdCommand,) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_setting');
            const newCommand = await DeleteIdSchema.parseAsync(command);
            const {commonExpenseDeleteUseCase} = commonExpenseContainer()
            await commonExpenseDeleteUseCase.handle(newCommand, workSpaceId, traceId, {ip, userAgent});
            revalidatePath("/billing/common-expense")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};

