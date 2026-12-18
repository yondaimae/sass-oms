import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterReadingPublicService} from './meterReadingPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockFindByCycleUseCase = {handle: vi.fn()};
const mockReviseCorrectionUseCase = {handle: vi.fn()};
const mockCreateForInvoiceUseCase = {handle: vi.fn()};
const mockListUseCase = {handle: vi.fn()};
const mockLatestCycleUseCase = {handle: vi.fn()};
const mockRepriceableCountUseCase = {handle: vi.fn()};
const mockRepriceUseCase = {handle: vi.fn()};

describe('MeterReadingPublicService', () => {
    let service: MeterReadingPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new MeterReadingPublicService(mockFindByCycleUseCase as any, mockReviseCorrectionUseCase as any, mockCreateForInvoiceUseCase as any, mockListUseCase as any, mockLatestCycleUseCase as any, mockRepriceableCountUseCase as any, mockRepriceUseCase as any);
    });

    it('findByCycle reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockFindByCycleUseCase.handle.mockResolvedValueOnce([]);

        await service.findByCycle('ws-1', ['room-1'], 7, 2026);

        expect(mockFindByCycleUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', roomId: ['room-1'], cycleMonth: 7, cycleYear: 2026},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
    });

    it('reviseCorrection reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '10.0.0.1', userAgent: 'billing-service'}});
        const command = {previousSourceId: 'reading-1', newPrevReading: 10, newCurrReading: 25, actorId: 'actor-1', workSpaceId: 'ws-1'};
        mockReviseCorrectionUseCase.handle.mockResolvedValueOnce({sourceId: 'reading-2', amount: 75});

        await service.reviseCorrection(command);

        expect(mockReviseCorrectionUseCase.handle).toHaveBeenCalledWith(
            command,
            'trace-2',
            {ip: '10.0.0.1', userAgent: 'billing-service'},
        );
    });

    it('createForInvoice reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '10.0.0.2', userAgent: 'billing-service'}});
        const command = {
            roomId: 'room-1', type: 'ELECTRIC' as const, prevReading: 10, currReading: 50,
            cycleMonth: 6, cycleYear: 2026, actorId: 'actor-1', workSpaceId: 'ws-1',
        };
        mockCreateForInvoiceUseCase.handle.mockResolvedValueOnce({sourceId: 'reading-3', amount: 320});

        await service.createForInvoice(command);

        expect(mockCreateForInvoiceUseCase.handle).toHaveBeenCalledWith(
            command,
            'trace-3',
            {ip: '10.0.0.2', userAgent: 'billing-service'},
        );
    });

    it('list reads traceId/audit from ALS and forwards a filter built from workSpaceId to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-4', audit: {ip: '10.0.0.3', userAgent: 'billing-service'}});
        mockListUseCase.handle.mockResolvedValueOnce({data: [], total: 0});

        await service.list({skip: 0, take: 1000, workSpaceId: 'ws-1'});

        expect(mockListUseCase.handle).toHaveBeenCalledWith(
            {skip: 0, take: 1000, filter: {workSpaceId: 'ws-1'}},
            'trace-4',
            {ip: '10.0.0.3', userAgent: 'billing-service'},
        );
    });

    // docs/fix/billing/rate-change-flow.md — การเปลี่ยนอัตราจาก billing ผ่าน Public Service เดียวกัน
    it('rate change: forwards the latest reading month, repriceable count and reprice to their use cases with traceId/audit', async () => {
        const audit = {ip: '10.0.0.9', userAgent: 'billing-service'};
        vi.mocked(getAuditContext).mockReturnValue({traceId: 'trace-9', audit});
        const scope = {workSpaceId: 'ws-1', type: 'WATER' as const, cycleMonth: 10, cycleYear: 2026, newPrice: 7, excludeRoomIds: []};

        await service.findLatestReadingCycle('ws-1', 'WATER');
        await service.countRepriceable(scope);
        await service.repriceReadings({...scope, reason: 'r', actorId: 'owner-1'});

        expect(mockLatestCycleUseCase.handle).toHaveBeenCalledWith({workSpaceId: 'ws-1', type: 'WATER'}, 'trace-9', audit);
        expect(mockRepriceableCountUseCase.handle).toHaveBeenCalledWith(scope, 'trace-9', audit);
        expect(mockRepriceUseCase.handle).toHaveBeenCalledWith({...scope, reason: 'r', actorId: 'owner-1'}, 'trace-9', audit);
    });
});
