import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {IMeterRecordReviseRepository} from "@/server/billing/domain/contracts/meterRecordRevise.repository";
import {IMeterRecordListRepository} from "@/server/billing/domain/contracts/meterRecord.repository";
import {IMeterRateChangeRepository, MeterRepriceScope} from "@/server/billing/domain/contracts/meterRateChange.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    MeterReadingFindByCycleUseCase
} from "@/server/meter/applications/meter-reading-find-by-cycle/meterReadingFindByCycle.usecase";
import {
    MeterRecordReviseCorrectionUseCase
} from "@/server/meter/applications/meter-record-revise-correction/meterRecordReviseCorrection.usecase";
import {
    MeterRecordCreateForInvoiceUseCase
} from "@/server/meter/applications/meter-record-create-for-invoice/meterRecordCreateForInvoice.usecase";
import {MeterRecordListUseCase} from "@/server/meter/applications/meter-record-list/meterRecordList.usecase";
import {
    MeterLatestReadingCycleReadUseCase
} from "@/server/meter/applications/meter-latest-reading-cycle-read/meterLatestReadingCycleRead.usecase";
import {
    MeterRepriceableCountReadUseCase
} from "@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.usecase";
import {MeterReadingRepriceUseCase} from "@/server/meter/applications/meter-reading-reprice/meterReadingReprice.usecase";

export class MeterReadingPublicService implements IMeterReadingRepository, IMeterRecordReviseRepository, IMeterRecordListRepository, IMeterRateChangeRepository {
    constructor(
        private readonly meterReadingFindByCycleUseCase: MeterReadingFindByCycleUseCase,
        private readonly meterRecordReviseCorrectionUseCase: MeterRecordReviseCorrectionUseCase,
        private readonly meterRecordCreateForInvoiceUseCase: MeterRecordCreateForInvoiceUseCase,
        private readonly meterRecordListUseCase: MeterRecordListUseCase,
        private readonly meterLatestReadingCycleReadUseCase: MeterLatestReadingCycleReadUseCase,
        private readonly meterRepriceableCountReadUseCase: MeterRepriceableCountReadUseCase,
        private readonly meterReadingRepriceUseCase: MeterReadingRepriceUseCase,
    ) {
    }

    findByCycle(workSpaceId: string, roomId: string[], cycleMonth: number, cycleYear: number) {
        const {traceId, audit} = getAuditContext();
        return this.meterReadingFindByCycleUseCase.handle({workSpaceId, roomId, cycleMonth, cycleYear}, traceId, audit);
    }

    reviseCorrection(command: {
        previousSourceId: string;
        newPrevReading: number;
        newCurrReading: number;
        actorId: string;
        workSpaceId: string;
    }) {
        const {traceId, audit} = getAuditContext();
        return this.meterRecordReviseCorrectionUseCase.handle(command, traceId, audit);
    }

    createForInvoice(command: {
        roomId: string;
        type: 'ELECTRIC' | 'WATER';
        prevReading: number;
        currReading: number;
        cycleMonth: number;
        cycleYear: number;
        actorId: string;
        workSpaceId: string;
    }) {
        const {traceId, audit} = getAuditContext();
        return this.meterRecordCreateForInvoiceUseCase.handle(command, traceId, audit);
    }

    list(command: { skip: number; take: number; workSpaceId: string }) {
        const {traceId, audit} = getAuditContext();
        return this.meterRecordListUseCase.handle({
            skip: command.skip,
            take: command.take,
            filter: {workSpaceId: command.workSpaceId},
        }, traceId, audit);
    }

    findLatestReadingCycle(workSpaceId: string, type: 'ELECTRIC' | 'WATER') {
        const {traceId, audit} = getAuditContext();
        return this.meterLatestReadingCycleReadUseCase.handle({workSpaceId, type}, traceId, audit);
    }

    countRepriceable(scope: MeterRepriceScope) {
        const {traceId, audit} = getAuditContext();
        return this.meterRepriceableCountReadUseCase.handle(scope, traceId, audit);
    }

    repriceReadings(command: MeterRepriceScope & { reason: string; actorId: string }) {
        const {traceId, audit} = getAuditContext();
        return this.meterReadingRepriceUseCase.handle(command, traceId, audit);
    }
}
