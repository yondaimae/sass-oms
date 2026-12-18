'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {UserInviteCommand, userInviteSchema} from "@/server/users/applications/dto/userManagement.dto";
import {userContainer} from "@/server/users/di/user.container";
import {revalidatePath} from "next/cache";

export const userInviteAction = async (command: UserInviteCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, tenantId, actorId} = await getAuthorizedActionContext(traceId, 'add_user');
            // actorProfileId จาก session เท่านั้น (อีเมลแจ้งคนที่ถูกเพิ่มบอกว่าใครเพิ่ม) ดู docs/fix/users/add-member-from-other-tenant.md
            const newCommand = await userInviteSchema.parseAsync({...command, workSpaceId, tenantId, actorProfileId: actorId});
            const {userInviteUseCase} = userContainer()
            await userInviteUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/users")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
