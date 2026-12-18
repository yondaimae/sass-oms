import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UtilitySettingFindForCycleOrchestrator} from './utilitySettingFindForCycle.orchestrator';
import {IUtilitySettingRepository} from '@/server/billing/domain/repositories/utilitySetting.repository';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';

const makeRepo = (): IUtilitySettingRepository => ({
    findForCycle: vi.fn(),
    findChainHead: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

describe('UtilitySettingFindForCycleOrchestrator', () => {
    let repo: IUtilitySettingRepository;
    let orchestrator: UtilitySettingFindForCycleOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new UtilitySettingFindForCycleOrchestrator(repo);
    });

    it('Rule B: reads the rate of the given month', async () => {
        vi.mocked(repo.findForCycle).mockResolvedValueOnce(null);
        await orchestrator.execute({workSpaceId: 'ws-1', type: 'ELECTRIC', cycleMonth: 10, cycleYear: 2026});
        expect(repo.findForCycle).toHaveBeenCalledWith('ws-1', 'ELECTRIC', 10, 2026);
    });

    it('returns whatever the repository returns', async () => {
        const entity = UtilitySettingEntity.create({workSpaceId: 'ws-1', type: 'WATER', unitPrice: 18, isActive: true});
        vi.mocked(repo.findForCycle).mockResolvedValueOnce(entity);
        const result = await orchestrator.execute({workSpaceId: 'ws-1', type: 'WATER', cycleMonth: 10, cycleYear: 2026});
        expect(result).toBe(entity);
    });
});
