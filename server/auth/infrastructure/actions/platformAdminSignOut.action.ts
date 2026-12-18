'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {authContainer} from "@/server/auth/di/auth.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// แยกจาก signOutAction เพื่อยืนยันว่าเป็น platform admin จริงและส่ง actorId ที่ resolve แล้วเข้า audit (signOutAction ไม่เช็ค membership แล้ว —
// docs/fix/auth/removed-member-signin.md)
// อยู่ใน auth (เจ้าของ sign-out) ไม่ใช่ platformAdmin — action ห้าม import domain อื่น (docs/fix/architecture/ddd-boundaries-lint-gaps.md)
export const platformAdminSignOutAction = async () => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, actorId, supabaseServer} = await getPlatformAdminContext(traceId);
            const {signOutUseCase} = authContainer(supabaseServer);
            await signOutUseCase.handle(traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
