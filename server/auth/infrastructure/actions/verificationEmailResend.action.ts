'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {
    VerificationEmailResendCommand,
    verificationEmailResendSchema
} from "@/server/auth/applications/dto/verificationEmailResend.dto";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";

// C1 — ไม่ต้อง login (ผู้ใช้ยังยืนยันอีเมลไม่ได้) เหมือน forgotPasswordAction — rate limit ต่ออีเมล/IP อยู่ใน orchestrator
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export const verificationEmailResendAction = async (command: VerificationEmailResendCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent} = await getRequestMeta();
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {verificationEmailResendUseCase} = authContainer(supabaseServer);
            const newCommand = await verificationEmailResendSchema.parseAsync(command);
            return await verificationEmailResendUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
