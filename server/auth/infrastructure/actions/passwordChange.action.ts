'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {PasswordChangeCommand, PasswordChangeSchema} from "@/server/auth/applications/dto/passwordChange.dto";
import {authContainer} from "@/server/auth/di/auth.container";
import {UnauthorizedError} from "@/server/auth/domain/errors/auth.error";

export const passwordChangeAction = async (command: PasswordChangeCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, supabaseServer} = await getAuthorizedActionContext(traceId);
            const {data} = await supabaseServer.auth.getUser();
            if (!data.user?.email) {
                throw new UnauthorizedError();
            }
            const newCommand = await PasswordChangeSchema.parseAsync(command);
            const {passwordChangeUseCase} = authContainer(supabaseServer);
            await passwordChangeUseCase.handle({...newCommand, email: data.user.email}, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
