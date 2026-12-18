import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignOutUseCase} from './signOut.usecase';
import {SignOutOrchestrator} from './signOut.orchestrator';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()}) as unknown as WinstonLogger;

describe('SignOutUseCase', () => {
    let orchestrator: {execute: ReturnType<typeof vi.fn>};
    let logger: WinstonLogger;
    let useCase: SignOutUseCase;

    beforeEach(() => {
        orchestrator = {execute: vi.fn()};
        logger = makeLogger();
        useCase = new SignOutUseCase(orchestrator as unknown as SignOutOrchestrator, logger);
    });

    it('audits the account id read by the orchestrator when the action has none', async () => {
        orchestrator.execute.mockResolvedValueOnce('user-1');
        await useCase.handle('trace-1', {ip: '1.1.1.1', userAgent: 'ua'});
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('sign out successful'),
            expect.objectContaining({actorId: 'user-1', entityId: 'user-1'}));
    });

    it('keeps the actor id the caller already resolved (platform admin)', async () => {
        orchestrator.execute.mockResolvedValueOnce('user-1');
        await useCase.handle('trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('sign out successful'),
            expect.objectContaining({actorId: 'admin-1'}));
    });

    it('re-throws the orchestrator error', async () => {
        orchestrator.execute.mockRejectedValueOnce(new Error('boom'));
        await expect(useCase.handle('trace-1')).rejects.toThrow('boom');
    });
});
