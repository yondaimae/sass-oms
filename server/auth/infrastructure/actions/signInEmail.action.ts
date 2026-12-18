'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {SignInEmailCommand, signInEmailSchema} from "@/server/auth/applications/dto/signIn.dto";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";

export const signInEmailAction = async (command: SignInEmailCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {signInEmailUseCase} = authContainer(supabaseServer);
            const newCommand = await signInEmailSchema.parseAsync(command);
            return await signInEmailUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
