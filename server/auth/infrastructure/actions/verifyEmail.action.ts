'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {VerifyEmailCommand, verifyEmailSchema} from "@/server/auth/applications/dto/verifyEmail.dto";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";

export const verifyEmailAction = async (command: VerifyEmailCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {verifyEmailUseCase} = authContainer(supabaseServer);
            const newCommand = await verifyEmailSchema.parseAsync(command);
            return await verifyEmailUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
