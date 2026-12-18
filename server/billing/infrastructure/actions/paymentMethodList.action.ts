'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    RequestListPaymentMethodCommand,
    RequestListPaymentMethodSchema
} from "@/server/billing/applications/dto/paymentMethod.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const paymentMethodListAction = async (command: ClientListRequest<RequestListPaymentMethodCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListPaymentMethodSchema.parseAsync({
                ...command,
                filter: {...command.filter, workSpaceId},
            });
            const {paymentMethodListUseCase} = paymentMethodContainer();
            return await paymentMethodListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
