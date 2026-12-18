import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const WorkspaceSwitchSchema = z.object({
    workspaceId: z.string().min(1, MessageKeyMap.validate.required),
});
export type WorkspaceSwitchCommand = z.infer<typeof WorkspaceSwitchSchema>;
