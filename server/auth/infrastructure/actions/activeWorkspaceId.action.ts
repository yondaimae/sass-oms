'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {ResponseError} from "@/server/share/dto/share.dto";

// workspace ที่ action ถัดไปจะบันทึกลงจริงตอนนี้ (cookie active_workspace_id + fallback เดียวกับทุก action) — หน้า dashboard ถามตอน tab
// กลับมาเห็น เพื่อตรวจว่า tab อื่นสลับ workspace ไปแล้วหรือยัง ไม่ต้อง permission (แค่สมาชิกที่ login) และไม่มี business logic จึงไม่มี use case
// ดู docs/fix/workspace/multi-tab-workspace-guard.md
export const activeWorkspaceIdAction = async (): Promise<{ workSpaceId: string } | ResponseError> => {
    return withTrace(
        async (traceId): Promise<{ workSpaceId: string } | ResponseError> => {
            const {workSpaceId} = await getAuthorizedActionContext(traceId);
            return {workSpaceId};
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
