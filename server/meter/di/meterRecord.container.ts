import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {MeterRecordPrismaRepository} from "@/server/meter/infrastructure/prisma/meterRecord.prisma.repository";
import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";
import {
    MeterRecordCreateOrchestrator
} from "@/server/meter/applications/meter-record-create/meterRecordCreate.orchestrator";
import {MeterRecordCreateUseCase} from "@/server/meter/applications/meter-record-create/meterRecordCreate.usecase";
import {MeterRecordListOrchestrator} from "@/server/meter/applications/meter-record-list/meterRecordList.orchestrator";
import {MeterRecordListUseCase} from "@/server/meter/applications/meter-record-list/meterRecordList.usecase";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {billingConfigPublicService} from "@/server/billing/di/billingConfigPublic.container";
import {MeterEditableGuardService} from "@/server/meter/domain/services/meterEditableGuard.service";

export const meterRecordContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const meterRecordPrismaRepository = new MeterRecordPrismaRepository(prisma);
    const roomRepo = roomPublicService();
    // BillingConfigPublicService ตัวเดียวใช้ได้ทั้ง billingConfigRepo/utilitySettingRepo/billingCycleRepo
    // เพราะ implements ทั้ง 3 contract ของ meter พร้อมกัน (ดู server/billing/infrastructure/services/billingConfigPublic.service.ts)
    const billingPublicService = billingConfigPublicService();
    const billingConfigRepo = billingPublicService;
    const utilitySettingRepo = billingPublicService;
    // Domain Services
    const meterEditableGuard = new MeterEditableGuardService(billingPublicService);

    // Application Layer
    // repository ผูก tx ของ usecase — แถวเดือนนี้กับแถวเดือนถัดไปที่เลื่อนเลขครั้งก่อนเขียนพร้อมกัน (docs/fix/meter/meter-reading-correction.md)
    // read ข้าม domain (billing/rooms) ไม่ต้องอยู่ใน tx
    const meterRecordCreateOrchestratorFactory = (tx: ITransactionClient) => new MeterRecordCreateOrchestrator(
        new MeterRecordPrismaRepository(tx), billingConfigRepo, roomRepo, utilitySettingRepo, meterEditableGuard, billingPublicService,
    );
    const meterRecordCreateUseCase = new MeterRecordCreateUseCase(new PrismaUnitOfWorkFactory(prisma), meterRecordCreateOrchestratorFactory, logger);
    const meterRecordListOrchestrator = new MeterRecordListOrchestrator(meterRecordPrismaRepository, roomRepo);
    const meterRecordListUseCase = new MeterRecordListUseCase(meterRecordListOrchestrator, logger);
    // ไม่มี update/delete use case — ค่ามิเตอร์เขียนได้ทาง create (soft-replace) เท่านั้น แก้หลังออกบิลผ่าน Edit Invoice
    // ดู docs/fix/meter/meter-record-write-integrity.md

    // Return
    return {
        meterRecordCreateUseCase,
        meterRecordListUseCase,
    };
}
