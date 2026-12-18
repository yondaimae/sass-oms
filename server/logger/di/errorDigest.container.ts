import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {createEventBus} from "@/server/share/events/eventBus.factory";
import {errorDigestNotificationHandlers} from "@/server/notification/di/notificationHandlers.container";
import {ERROR_DIGEST_READY_EVENT} from "@/server/logger/domain/events/errorDigestReady.event";
import {ErrorDigestPrismaRepository} from "@/server/logger/infrastructure/prisma/errorDigest.prisma.repository";
import {ErrorDigestRunOrchestrator} from "@/server/logger/applications/error-digest-run/errorDigestRun.orchestrator";
import {ErrorDigestRunUseCase} from "@/server/logger/applications/error-digest-run/errorDigestRun.usecase";

// job รายวันส่งอีเมลสรุป error — logger เป็นเจ้าของ event จึงผูก handler ของ notification ที่นี่ ดู docs/feature/logger/error-digest-email.md
export const errorDigestContainer = () => {
    const logger = new WinstonLogger();
    const eventBus = createEventBus();
    const {errorDigestHandler} = errorDigestNotificationHandlers();
    eventBus.subscribe(ERROR_DIGEST_READY_EVENT, errorDigestHandler);
    const orchestrator = new ErrorDigestRunOrchestrator(new ErrorDigestPrismaRepository(prisma), eventBus);
    return {errorDigestRunUseCase: new ErrorDigestRunUseCase(orchestrator, logger)};
};
