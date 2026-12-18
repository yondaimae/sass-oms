import {MeterRecordPrismaRepository} from "@/server/meter/infrastructure/prisma/meterRecord.prisma.repository";
import {
    MeterReadingFindByCycleOrchestrator
} from "@/server/meter/applications/meter-reading-find-by-cycle/meterReadingFindByCycle.orchestrator";
import {
    MeterReadingFindByCycleUseCase
} from "@/server/meter/applications/meter-reading-find-by-cycle/meterReadingFindByCycle.usecase";
import {
    MeterRecordReviseCorrectionOrchestrator
} from "@/server/meter/applications/meter-record-revise-correction/meterRecordReviseCorrection.orchestrator";
import {
    MeterRecordReviseCorrectionUseCase
} from "@/server/meter/applications/meter-record-revise-correction/meterRecordReviseCorrection.usecase";
import {
    MeterRecordCreateForInvoiceOrchestrator
} from "@/server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.orchestrator";
import {
    MeterRecordCreateForInvoiceUseCase
} from "@/server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.usecase";
import {
    MeterRecordListOrchestrator
} from "@/server/meter/applications/meter-record-list/meterRecordList.orchestrator";
import {MeterRecordListUseCase} from "@/server/meter/applications/meter-record-list/meterRecordList.usecase";
import {
    MeterLatestReadingCycleReadOrchestrator
} from "@/server/meter/applications/meter-latest-reading-cycle-read/meterLatestReadingCycleRead.orchestrator";
import {
    MeterLatestReadingCycleReadUseCase
} from "@/server/meter/applications/meter-latest-reading-cycle-read/meterLatestReadingCycleRead.usecase";
import {
    MeterRepriceableCountReadOrchestrator
} from "@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.orchestrator";
import {
    MeterRepriceableCountReadUseCase
} from "@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.usecase";
import {
    MeterReadingRepriceOrchestrator
} from "@/server/meter/applications/meter-reading-reprice/meterReadingReprice.orchestrator";
import {MeterReadingRepriceUseCase} from "@/server/meter/applications/meter-reading-reprice/meterReadingReprice.usecase";
import {MeterReadingPublicService} from "@/server/meter/infrastructure/services/meterReadingPublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma, PrismaClient} from "@/server/share/libs/prisma";
import {billingConfigPublicService} from "@/server/billing/di/billingConfigPublic.container";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {MeterEditableGuardService} from "@/server/meter/domain/services/meterEditableGuard.service";

type PrismaClientLike = PrismaClient | ITransactionClient;

// รับ client param (default = top-level prisma) เพราะ reviseCorrection ถูกเรียกจาก
// InvoiceItemReviseOrchestrator ของ billing ภายใน Unit of Work เดียวกับ InvoiceItem/Invoice/BillingCycle
// write (ดู server/billing/di/invoice.container.ts) — ต้อง inject tx เดียวกันเข้ามาเพื่อให้ MeterReading
// write เป็น atomic กับ transaction ฝั่ง billing จริงๆ ไม่ใช่แยก transaction ของตัวเอง (findByCycle ที่เป็น
// read อย่างเดียวก็ยังเรียก meterReadingPublicService() เฉยๆ ได้ตามปกติ ใช้ default prisma)
export const meterReadingPublicService = (client: PrismaClientLike = prisma) => {
    const logger = new WinstonLogger();
    const meterRecordRepository = new MeterRecordPrismaRepository(client);
    // อ่านอย่างเดียว ไม่ต้องอยู่ใน tx ของผู้เรียก — ใช้กรองห้องที่ถูกลบ/ตรวจห้องแทน join + FK ไป rooms (phase 4)
    const roomRepository = roomPublicService();
    const meterReadingFindByCycleUseCase = new MeterReadingFindByCycleUseCase(
        new MeterReadingFindByCycleOrchestrator(meterRecordRepository),
        logger,
    );
    // อ่านบิล live ของเดือนถัดไปนอก tx ของผู้เรียก ก่อนเลื่อนเลขครั้งก่อน (docs/fix/meter/meter-reading-correction.md)
    const meterEditableGuard = new MeterEditableGuardService(billingConfigPublicService());
    const meterRecordReviseCorrectionUseCase = new MeterRecordReviseCorrectionUseCase(
        new MeterRecordReviseCorrectionOrchestrator(meterRecordRepository, roomRepository, meterEditableGuard),
        logger,
    );
    // billingConfigPublicService implements meter's IUtilitySettingRepository contract (unit price ต่อ
    // workspace มาจาก Settings > Utility Rates ฝั่ง billing เสมอ ไม่ใช่ input ที่ผู้ใช้กรอกเอง — ดู
    // MeterRecordCreateOrchestrator ที่ใช้ pattern เดียวกัน)
    const utilitySettingRepository = billingConfigPublicService();
    const meterRecordCreateForInvoiceUseCase = new MeterRecordCreateForInvoiceUseCase(
        new MeterRecordCreateForInvoiceOrchestrator(meterRecordRepository, utilitySettingRepository, roomRepository),
        logger,
    );
    const meterRecordListUseCase = new MeterRecordListUseCase(
        new MeterRecordListOrchestrator(meterRecordRepository, roomRepository),
        logger,
    );
    // repriceReadings ต้องได้ tx ของการเปลี่ยนอัตรา (docs/fix/billing/rate-change-flow.md) — ผูก client เดียวกับ repo ข้างบน
    const meterLatestReadingCycleReadUseCase = new MeterLatestReadingCycleReadUseCase(
        new MeterLatestReadingCycleReadOrchestrator(meterRecordRepository),
        logger,
    );
    const meterRepriceableCountReadUseCase = new MeterRepriceableCountReadUseCase(
        new MeterRepriceableCountReadOrchestrator(meterRecordRepository),
        logger,
    );
    const meterReadingRepriceUseCase = new MeterReadingRepriceUseCase(
        new MeterReadingRepriceOrchestrator(meterRecordRepository),
        logger,
    );
    return new MeterReadingPublicService(
        meterReadingFindByCycleUseCase,
        meterRecordReviseCorrectionUseCase,
        meterRecordCreateForInvoiceUseCase,
        meterRecordListUseCase,
        meterLatestReadingCycleReadUseCase,
        meterRepriceableCountReadUseCase,
        meterReadingRepriceUseCase,
    );
};
