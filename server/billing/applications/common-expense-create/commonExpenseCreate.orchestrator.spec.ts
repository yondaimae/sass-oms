import {describe, it, expect, vi, beforeEach} from 'vitest';
import {CommonExpenseCreateOrchestrator} from './commonExpenseCreate.orchestrator';
import {ICommonExpenseRepository} from '@/server/billing/domain/repositories/commonExpense.repository';
import {ICommonExpenseSettingRepository} from '@/server/billing/domain/repositories/commonExpenseSetting.repository';
import {CommonExpenseNameExistError} from '@/server/billing/domain/errors/billing.error';
import {CommonExpenseEntity} from '@/server/billing/domain/entities/commonExpense.entity';
import {CommonExpenseCommand} from '@/server/billing/applications/dto/commonExpense.dto';

const makeRepo = (): ICommonExpenseRepository => ({
    create: vi.fn(),
    findByName: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

const COMMAND: CommonExpenseCommand = {
    workSpaceId: 'ws-1',
    name: 'ค่าเก็บขยะ',
    amount: 100,
    method: 'PER_ROOM',
    isActive: true,
};

describe('CommonExpenseCreateOrchestrator', () => {
    let repo: ICommonExpenseRepository;
    let settingRepo: ICommonExpenseSettingRepository;
    let orchestrator: CommonExpenseCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        settingRepo = {isNotCollected: vi.fn(), setNotCollected: vi.fn()};
        orchestrator = new CommonExpenseCreateOrchestrator(repo, settingRepo);
    });

    // APP-04a — เปลี่ยนใจภายหลังได้: เพิ่มรายการแล้วเลิกสถานะ "ไม่เก็บค่าส่วนกลาง" (docs/feature/launch/phase1-sales-launch.md § 7)
    it('Rule D: adding an expense clears the not-collected flag of the workspace', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(COMMAND);

        expect(settingRepo.setNotCollected).toHaveBeenCalledWith('ws-1', false);
    });

    it('Rule D: does not touch the flag when the create is rejected', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'existing-1', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 100, method: 'PER_ROOM', isActive: true,
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(CommonExpenseNameExistError);
        expect(settingRepo.setNotCollected).not.toHaveBeenCalled();
    });

    it('throws CommonExpenseNameExistError when the name is already used in the workspace', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'existing-1', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 100, method: 'FIXED', isActive: true,
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(CommonExpenseNameExistError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('scopes the duplicate-name check to the workspace (no roomId)', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'expense-1', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 100, method: 'FIXED', isActive: true,
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findByName).toHaveBeenCalledWith('ค่าเก็บขยะ', 'ws-1');
    });

    it('creates with reason=REASON_INITIAL and referenceId=null when the name is free', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'expense-1', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 100, method: 'FIXED', isActive: true,
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result?.id).toBe('expense-1');
        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({reason: 'บันทึกประจำเดือน', referenceId: null});
    });
});
