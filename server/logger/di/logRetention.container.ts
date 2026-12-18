import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {LogRetentionPrismaRepository} from "@/server/logger/infrastructure/prisma/logRetention.prisma.repository";
import {LogRetentionRunOrchestrator} from "@/server/logger/applications/log-retention-run/logRetentionRun.orchestrator";
import {LogRetentionRunUseCase} from "@/server/logger/applications/log-retention-run/logRetentionRun.usecase";

// job รายวันลบ AuditLog/ErrorLog ที่เกินอายุ (B6) ดู docs/feature/logger/b6-data-retention.md
export const logRetentionContainer = () => {
    const logger = new WinstonLogger();
    const orchestrator = new LogRetentionRunOrchestrator(new LogRetentionPrismaRepository(prisma));
    return {logRetentionRunUseCase: new LogRetentionRunUseCase(orchestrator, logger)};
};
