'use server'
import {setAuditContext, withTrace} from "@/server/share/libs/withTrace";
import {authContainer} from "@/server/auth/di/auth.container";
import {SignUpEmailInput, signUpEmailSchema} from "@/server/auth/applications/dto/signup.dto";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getRequestMeta} from "@/server/share/libs/requestMeta";
import {cookies} from "next/headers";
import {getSupabaseServer} from "@/server/share/libs/supabase/server";
import {PRODUCT} from "@/server/share/config/product";
import {SignUpDisabledError} from "@/server/auth/domain/errors/auth.error";

export const signupEmailAction = async (command: SignUpEmailInput) => {
    return withTrace(
        async (traceId) => {
            // B1 — ปิดการสมัครแล้ว (หน้า /signup เป็น 404) กันยิง action ตรง: ปฏิเสธก่อนแตะ Supabase/สร้าง tenant — โค้ด signup คงไว้
            if (!PRODUCT.signupEnabled) throw new SignUpDisabledError();
            const {ip, userAgent} = await getRequestMeta();
            // ยังไม่ login จึงไม่ผ่าน getAuthorizedActionContext() — ตั้ง audit context เองให้ Public Service ของ
            // tenant/workSpaces/users บันทึก ip/userAgent ของผู้สมัครลง AuditLog (ยังไม่มี actorId)
            setAuditContext({ip, userAgent});
            const cookieStore = await cookies();
            const supabaseServer = await getSupabaseServer(cookieStore);
            const {signupEmailUseCase} = authContainer(supabaseServer);
            // ส่งค่าที่ผ่าน validate แล้วเท่านั้น และไม่ส่ง confirmPassword ต่อ (ใช้แค่ตรวจว่าพิมพ์ตรงกัน)
            const {confirmPassword: _confirmPassword, ...newCommand} = await signUpEmailSchema.parseAsync(command);
            return await signupEmailUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
