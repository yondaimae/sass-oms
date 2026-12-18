import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingConfigPublicService} from './billingConfigPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockBillingConfigReadUseCase = {handle: vi.fn()};
const mockUtilitySettingFindForCycleUseCase = {handle: vi.fn()};
const mockBillingCycleFindInvoicedRoomsUseCase = {handle: vi.fn()};
const mockOnboardingSetupCompleteReadUseCase = {handle: vi.fn()};

describe('BillingConfigPublicService', () => {
    let service: BillingConfigPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new BillingConfigPublicService(
            mockBillingConfigReadUseCase as any,
            mockUtilitySettingFindForCycleUseCase as any,
            mockBillingCycleFindInvoicedRoomsUseCase as any,
            mockOnboardingSetupCompleteReadUseCase as any,
        );
    });

    it('findByWorkSpaceId reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'meter-service'}});
        mockBillingConfigReadUseCase.handle.mockResolvedValueOnce({cutOffDay: 5});

        await service.findByWorkSpaceId('ws-1');

        expect(mockBillingConfigReadUseCase.handle).toHaveBeenCalledWith(
            'ws-1',
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'meter-service'},
        );
    });

    it('findForCycle reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '127.0.0.1', userAgent: 'meter-service'}});
        mockUtilitySettingFindForCycleUseCase.handle.mockResolvedValueOnce(null);

        await service.findForCycle('ws-1', 'ELECTRIC', 10, 2026);

        expect(mockUtilitySettingFindForCycleUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', type: 'ELECTRIC', cycleMonth: 10, cycleYear: 2026},
            'trace-2',
            {ip: '127.0.0.1', userAgent: 'meter-service'},
        );
    });

    it('findRoomIdsWithLiveInvoice reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '127.0.0.1', userAgent: 'meter-service'}});
        mockBillingCycleFindInvoicedRoomsUseCase.handle.mockResolvedValueOnce([]);

        await service.findRoomIdsWithLiveInvoice('ws-1', 7, 2026);

        expect(mockBillingCycleFindInvoicedRoomsUseCase.handle).toHaveBeenCalledWith(
            {workSpaceId: 'ws-1', cycleMonth: 7, cycleYear: 2026},
            'trace-3',
            {ip: '127.0.0.1', userAgent: 'meter-service'},
        );
    });

    // BR-40 — docs/fix/business-rules/phase1-br-fixes.md
    it('isSetupComplete goes through its own usecase with the ALS audit context', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-9', audit: {ip: '127.0.0.1', userAgent: 'meter-service'}});
        mockOnboardingSetupCompleteReadUseCase.handle.mockResolvedValueOnce(false);

        expect(await service.isSetupComplete('ws-1')).toBe(false);
        expect(mockOnboardingSetupCompleteReadUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-9', {ip: '127.0.0.1', userAgent: 'meter-service'});
    });
});
