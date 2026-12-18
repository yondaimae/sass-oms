import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {CommonExpensePrismaRepository} from "@/server/billing/infrastructure/prisma/commonExpense.prisma.repository";
import {
    CommonExpenseSettingPrismaRepository
} from "@/server/billing/infrastructure/prisma/commonExpenseSetting.prisma.repository";
import {
    CommonExpenseNotCollectedSetOrchestrator
} from "@/server/billing/applications/common-expense-not-collected-set/commonExpenseNotCollectedSet.orchestrator";
import {
    CommonExpenseNotCollectedSetUseCase
} from "@/server/billing/applications/common-expense-not-collected-set/commonExpenseNotCollectedSet.usecase";
import {
    CommonExpenseCreateOrchestrator
} from "@/server/billing/applications/common-expense-create/commonExpenseCreate.orchestrator";
import {
    CommonExpenseCreateUseCase
} from "@/server/billing/applications/common-expense-create/commonExpenseCreate.usecase";
import {
    CommonExpenseListOrchestrator
} from "@/server/billing/applications/common-expense-list/commonExpenseList.orchestrator";
import {CommonExpenseListUseCase} from "@/server/billing/applications/common-expense-list/commonExpenseList.usecase";
import {
    CommonExpenseUpdateOrchestrator
} from "@/server/billing/applications/common-expense-update/commonExpenseUpdate.orchestrator";
import {
    CommonExpenseUpdateUseCase
} from "@/server/billing/applications/common-expense-update/commonExpenseUpdate.usecase";
import {
    CommonExpenseDeleteOrchestrator
} from "@/server/billing/applications/common-expense-delete/commonExpenseDelete.orchestrator";
import {
    CommonExpenseDeleteUseCase
} from "@/server/billing/applications/common-expense-delete/commonExpenseDelete.usecase";

export const commonExpenseContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const commonExpensePrismaRepository = new CommonExpensePrismaRepository(prisma);
    const commonExpenseSettingRepository = new CommonExpenseSettingPrismaRepository(prisma);
    // Application Layer
    const commonExpenseCreateOrchestrator = new CommonExpenseCreateOrchestrator(commonExpensePrismaRepository, commonExpenseSettingRepository);
    const commonExpenseCreateUseCase = new CommonExpenseCreateUseCase(commonExpenseCreateOrchestrator, logger);
    const commonExpenseListOrchestrator = new CommonExpenseListOrchestrator(commonExpensePrismaRepository, commonExpenseSettingRepository);
    const commonExpenseListUseCase = new CommonExpenseListUseCase(commonExpenseListOrchestrator, logger);
    const commonExpenseUpdateOrchestrator = new CommonExpenseUpdateOrchestrator(commonExpensePrismaRepository);
    const commonExpenseUpdateUseCase = new CommonExpenseUpdateUseCase(commonExpenseUpdateOrchestrator, logger);
    const commonExpenseDeleteOrchestrator = new CommonExpenseDeleteOrchestrator(commonExpensePrismaRepository);
    const commonExpenseDeleteUseCase = new CommonExpenseDeleteUseCase(commonExpenseDeleteOrchestrator, logger);
    const commonExpenseNotCollectedSetUseCase = new CommonExpenseNotCollectedSetUseCase(
        new CommonExpenseNotCollectedSetOrchestrator(commonExpensePrismaRepository, commonExpenseSettingRepository),
        logger,
    );
    // Return
    return {
        commonExpenseCreateUseCase,
        commonExpenseListUseCase,
        commonExpenseUpdateUseCase,
        commonExpenseDeleteUseCase,
        commonExpenseNotCollectedSetUseCase,
    }
}
