import {describe, it, expect, vi, beforeEach} from 'vitest';
import {CommonExpenseNotCollectedSetOrchestrator} from './commonExpenseNotCollectedSet.orchestrator';
import {ICommonExpenseRepository} from '@/server/billing/domain/repositories/commonExpense.repository';
import {ICommonExpenseSettingRepository} from '@/server/billing/domain/repositories/commonExpenseSetting.repository';
import {CommonExpenseNotCollectedConflictError} from '@/server/billing/domain/errors/billing.error';

// APP-04a — "หอนี้ไม่เก็บค่าส่วนกลาง" แทนการสร้างรายการ 0 บาท (docs/feature/launch/phase1-sales-launch.md § 7)
const makeExpenseRepo = (): ICommonExpenseRepository => ({
    create: vi.fn(), findByName: vi.fn(), list: vi.fn(), update: vi.fn(), softDelete: vi.fn(), existsByWorkSpaceId: vi.fn(),
});
const makeSettingRepo = (): ICommonExpenseSettingRepository => ({isNotCollected: vi.fn(), setNotCollected: vi.fn()});

describe('CommonExpenseNotCollectedSetOrchestrator', () => {
    let expenseRepo: ICommonExpenseRepository;
    let settingRepo: ICommonExpenseSettingRepository;
    let orchestrator: CommonExpenseNotCollectedSetOrchestrator;

    beforeEach(() => {
        expenseRepo = makeExpenseRepo();
        settingRepo = makeSettingRepo();
        orchestrator = new CommonExpenseNotCollectedSetOrchestrator(expenseRepo, settingRepo);
    });

    it('Rule B: marks the workspace as not collecting common expenses when it has none', async () => {
        vi.mocked(expenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);

        await orchestrator.execute({workSpaceId: 'ws-1', actorId: 'actor-1'});

        expect(settingRepo.setNotCollected).toHaveBeenCalledWith('ws-1', true, 'actor-1');
    });

    it('Rule B: refuses while the workspace still has common expense items (ambiguous: collect or not?)', async () => {
        vi.mocked(expenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);

        await expect(orchestrator.execute({workSpaceId: 'ws-1', actorId: 'actor-1'}))
            .rejects.toBeInstanceOf(CommonExpenseNotCollectedConflictError);
        expect(settingRepo.setNotCollected).not.toHaveBeenCalled();
    });
});
