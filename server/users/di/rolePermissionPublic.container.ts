import {PermissionPrismaRepository} from "@/server/users/infrastructure/prisma/permission.prisma.repository";
import {
    RolePermissionFindFeatureKeysOrchestrator,
} from "@/server/users/applications/role-permission-find-feature-keys/rolePermissionFindFeatureKeys.orchestrator";
import {
    RolePermissionFindFeatureKeysUseCase,
} from "@/server/users/applications/role-permission-find-feature-keys/rolePermissionFindFeatureKeys.usecase";
import {RolePermissionPublicService} from "@/server/users/infrastructure/services/rolePermissionPublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";

export const rolePermissionPublicService = () => {
    const logger = new WinstonLogger();
    const permissionRepository = new PermissionPrismaRepository(prisma);
    const rolePermissionFindFeatureKeysUseCase = new RolePermissionFindFeatureKeysUseCase(
        new RolePermissionFindFeatureKeysOrchestrator(permissionRepository),
        logger,
    );
    return new RolePermissionPublicService(rolePermissionFindFeatureKeysUseCase);
};
