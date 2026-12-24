import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {presetPublicService} from "@/server/catalog/di/presetPublic.container";
import {OrderPrismaRepository} from "@/server/order/infrastructure/prisma/order.prisma.repository";
import {OrderPageReadOrchestrator} from "@/server/order/applications/order-page-read/orderPageRead.orchestrator";
import {OrderPageReadUseCase} from "@/server/order/applications/order-page-read/orderPageRead.usecase";
import {OrderCreateOrchestrator} from "@/server/order/applications/order-create/orderCreate.orchestrator";
import {OrderCreateUseCase} from "@/server/order/applications/order-create/orderCreate.usecase";
import {OrderUpdateOrchestrator} from "@/server/order/applications/order-update/orderUpdate.orchestrator";
import {OrderUpdateUseCase} from "@/server/order/applications/order-update/orderUpdate.usecase";
import {OrderCancelOrchestrator} from "@/server/order/applications/order-cancel/orderCancel.orchestrator";
import {OrderCancelUseCase} from "@/server/order/applications/order-cancel/orderCancel.usecase";
import {OrderDeleteOrchestrator} from "@/server/order/applications/order-delete/orderDelete.orchestrator";
import {OrderDeleteUseCase} from "@/server/order/applications/order-delete/orderDelete.usecase";
import {OrderDoneOrchestrator} from "@/server/order/applications/order-done/orderDone.orchestrator";
import {OrderDoneUseCase} from "@/server/order/applications/order-done/orderDone.usecase";
import {OrderReopenOrchestrator} from "@/server/order/applications/order-reopen/orderReopen.orchestrator";
import {OrderReopenUseCase} from "@/server/order/applications/order-reopen/orderReopen.usecase";
import {PackingListReadOrchestrator} from "@/server/order/applications/packing-list-read/packingListRead.orchestrator";
import {PackingListReadUseCase} from "@/server/order/applications/packing-list-read/packingListRead.usecase";
import {OrderProductionPrismaRepository} from "@/server/order/infrastructure/prisma/orderProduction.prisma.repository";
import {
    ProductionSummaryReadOrchestrator
} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator";
import {ProductionSummaryReadUseCase} from "@/server/order/applications/production-summary-read/productionSummaryRead.usecase";
import {ProductionRangeReadOrchestrator} from "@/server/order/applications/production-range-read/productionRangeRead.orchestrator";
import {ProductionRangeReadUseCase} from "@/server/order/applications/production-range-read/productionRangeRead.usecase";

// B4 — ออเดอร์ · ข้อมูล catalog ผ่าน PresetPublicService ของ catalog เท่านั้น (implements ICatalogOrderOptionsRepository) · ไม่มี cache
export const orderContainer = () => {
    const logger = new WinstonLogger();
    const repository = new OrderPrismaRepository(prisma);
    const catalog = presetPublicService();
    const production = new OrderProductionPrismaRepository(prisma);

    return {
        orderPageReadUseCase: new OrderPageReadUseCase(new OrderPageReadOrchestrator(repository, catalog), logger),
        orderCreateUseCase: new OrderCreateUseCase(new OrderCreateOrchestrator(repository, catalog), logger),
        orderUpdateUseCase: new OrderUpdateUseCase(new OrderUpdateOrchestrator(repository, catalog), logger),
        orderCancelUseCase: new OrderCancelUseCase(new OrderCancelOrchestrator(repository), logger),
        orderDeleteUseCase: new OrderDeleteUseCase(new OrderDeleteOrchestrator(repository), logger),
        // B6 — แท็บ "แพ็ก" + "เสร็จแล้ว" (อ่านออเดอร์ชุดเดียวกัน · ไม่ cache)
        packingListReadUseCase: new PackingListReadUseCase(new PackingListReadOrchestrator(repository), logger),
        orderDoneUseCase: new OrderDoneUseCase(new OrderDoneOrchestrator(repository), logger),
        // B6b — ย้อนออเดอร์ที่เสร็จแล้วกลับเป็นค้าง
        orderReopenUseCase: new OrderReopenUseCase(new OrderReopenOrchestrator(repository), logger),
        // B5 — แท็บ "ทำ" (อ่านออเดอร์ชุดเดียวกัน · ไม่ cache) · B7 รอบ 5 คอลัมน์แป้งจาก catalog
        productionSummaryReadUseCase: new ProductionSummaryReadUseCase(
            new ProductionSummaryReadOrchestrator(production, catalog), logger),
        // B8 — คำนวณยอดตามช่วงวันส่ง (ออเดอร์ค้างชุดเดียวกัน · ไม่ cache)
        productionRangeReadUseCase: new ProductionRangeReadUseCase(new ProductionRangeReadOrchestrator(production, catalog), logger),
    };
};
