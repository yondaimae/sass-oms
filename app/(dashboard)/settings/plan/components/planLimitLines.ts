import {Building2, DoorOpen, Sparkles, Users} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {PlanLimits} from "@/server/tenant/domain/repositories/tenant.repository";

// โควตาของแผน (การ์ดแผน + หน้ายืนยันราคา APP-18) — null = ไม่จำกัด (แผนไม่มี FeatureLimit ของ feature นั้น)
export function planLimitLines(limits: PlanLimits) {
    const plan = MessageKeyMap.content;
    return [
        {icon: DoorOpen, text: limits.rooms === null ? t(plan.planLimitRoomsUnlimited) : t(plan.planLimitRooms, {value: limits.rooms})},
        {icon: Building2, text: limits.workspaces === null ? t(plan.planLimitWorkspacesUnlimited) : t(plan.planLimitWorkspaces, {value: limits.workspaces})},
        {icon: Users, text: limits.users === null ? t(plan.planLimitUsersUnlimited) : t(plan.planLimitUsers, {value: limits.users})},
        // ทุกแผนที่ซื้อได้มีครบทุก feature (prisma/planCatalog.ts) — ต่างกันแค่โควตา
        {icon: Sparkles, text: t(plan.planAllFeatures)},
    ];
}
