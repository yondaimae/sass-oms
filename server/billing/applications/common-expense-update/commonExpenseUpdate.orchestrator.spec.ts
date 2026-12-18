import {describe, it, expect, vi, beforeEach} from 'vitest';
import {CommonExpenseUpdateOrchestrator} from './commonExpenseUpdate.orchestrator';
import {ICommonExpenseRepository} from '@/server/billing/domain/repositories/commonExpense.repository';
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
    id: 'expense-1',
    workSpaceId: 'ws-1',
    name: 'ค่าเก็บขยะ',
    amount: 150,
    method: 'FIXED',
    isActive: true,
};

describe('CommonExpenseUpdateOrchestrator', () => {
    let repo: ICommonExpenseRepository;
    let orchestrator: CommonExpenseUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new CommonExpenseUpdateOrchestrator(repo);
    });

    it('throws CommonExpenseNameExistError when another row already uses the name', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'other-1', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 100, method: 'FIXED', isActive: true,
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(CommonExpenseNameExistError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('excludes itself (id) from the duplicate-name check', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'expense-2', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 150, method: 'FIXED', isActive: true,
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findByName).toHaveBeenCalledWith('ค่าเก็บขยะ', 'ws-1', 'expense-1');
    });

    it('proceeds to update when the name is free', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(CommonExpenseEntity.create({
            id: 'expense-2', workSpaceId: 'ws-1', name: 'ค่าเก็บขยะ', amount: 150, method: 'FIXED', isActive: true,
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result?.id).toBe('expense-2');
    });
});
