'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {PaymentMethodCommand, PaymentMethodSchema} from "@/server/billing/applications/dto/paymentMethod.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";

export const paymentMethodUpdateAction = async (command: PaymentMethodCommand) => {
    return withTrace(
        async (traceId): Promise<PaymentMethodProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const newCommand = await PaymentMethodSchema.parseAsync({...command, workSpaceId});
            const {paymentMethodUpdateUseCase} = paymentMethodContainer();
            const result = await paymentMethodUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/payment-methods");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
