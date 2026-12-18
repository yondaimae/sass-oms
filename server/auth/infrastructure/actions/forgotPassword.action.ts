'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {ForgotPasswordCommand, forgotPasswordSchema} from "@/server/auth/applications/dto/forgotPassword.dto";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";

export const forgotPasswordAction = async (command: ForgotPasswordCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {forgotPasswordUseCase} = authContainer(supabaseServer);
            const newCommand = await forgotPasswordSchema.parseAsync(command);
            return await forgotPasswordUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
