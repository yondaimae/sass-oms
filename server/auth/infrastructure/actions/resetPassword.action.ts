'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {ResetPasswordCommand, resetPasswordSchema} from "@/server/auth/applications/dto/resetPassword.dto";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";

export const resetPasswordAction = async (command: ResetPasswordCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {resetPasswordUseCase} = authContainer(supabaseServer);
            const newCommand = await resetPasswordSchema.parseAsync(command);
            return await resetPasswordUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
