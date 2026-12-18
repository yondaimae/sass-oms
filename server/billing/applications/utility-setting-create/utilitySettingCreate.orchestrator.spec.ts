import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UtilitySettingCreateOrchestrator} from './utilitySettingCreate.orchestrator';
import {IUtilitySettingRepository} from '@/server/billing/domain/repositories/utilitySetting.repository';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';
import {UtilitySettingExistError} from '@/server/billing/domain/errors/utility.error';

const makeRepo = (): IUtilitySettingRepository => ({
    findForCycle: vi.fn(),
    findChainHead: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

// docs/business-rules.md ข้อ C3 — อัตราค่าน้ำ/ไฟตั้งได้ 1 รายการต่อประเภทต่อหอ (มิเตอร์อ่านราคาจากรายการนี้ — ข้อ M4)
describe('UtilitySettingCreateOrchestrator', () => {
    let repo: IUtilitySettingRepository;
    let orchestrator: UtilitySettingCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new UtilitySettingCreateOrchestrator(repo);
    });

    it('Rule C3: refuses a second rate for the same utility type and writes nothing', async () => {
        vi.mocked(repo.findChainHead).mockResolvedValueOnce({} as UtilitySettingEntity);

        await expect(orchestrator.execute({type: 'ELECTRIC', unitPrice: 8, isActive: true}, 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(UtilitySettingExistError);
        expect(repo.findChainHead).toHaveBeenCalledWith('ws-1', 'ELECTRIC');
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule C3: creates the rate when the dorm has none for that type, scoped to the dorm from the session', async () => {
        vi.mocked(repo.findChainHead).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({type: 'WATER', unitPrice: 18, isActive: true, workSpaceId: 'ws-from-client'}, 'ws-1', 'actor-1');

        expect(vi.mocked(repo.create).mock.calls[0][0].toJSON())
            .toMatchObject({workSpaceId: 'ws-1', type: 'WATER', unitPrice: 18});
    });

    // Rule D — docs/fix/billing/rate-change-flow.md: อัตราแรกของประเภทใช้ได้ตั้งแต่ต้น และรู้ว่าใครตั้ง
    it('Rule D: records who set the first rate, applying from the start', async () => {
        vi.mocked(repo.findChainHead).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({type: 'WATER', unitPrice: 18, isActive: true}, 'ws-1', 'actor-1');

        expect(vi.mocked(repo.create).mock.calls[0][0].toJSON())
            .toMatchObject({actorId: 'actor-1', effectiveFromCycle: null, referenceId: null});
    });

    it('Rule C3: a switched-off rate still counts as the type\'s rate', async () => {
        vi.mocked(repo.findChainHead).mockResolvedValueOnce(UtilitySettingEntity.create({type: 'WATER', unitPrice: 18, isActive: false}));

        await expect(orchestrator.execute({type: 'WATER', unitPrice: 20, isActive: true}, 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(UtilitySettingExistError);
    });
});
