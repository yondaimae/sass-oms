import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignupEmailUseCase} from './signupEmail.usecase';
import {SignUpEmailAlreadyExistsError} from '@/server/auth/domain/errors/auth.error';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const makeUnitOfWorkFactory = (): IUnitOfWorkFactory => ({
    create: vi.fn().mockReturnValue({
        runInTransaction: vi.fn().mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn({} as unknown)),
    }),
});

const command = {email: 'user@example.com', password: 'Passw0rd!', firstName: 'John', lastName: 'Doe'};

describe('SignupEmailUseCase', () => {
    let unitOfWorkFactory: IUnitOfWorkFactory;
    let orchestrationFactory: ReturnType<typeof vi.fn>;
    let useCase: SignupEmailUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        unitOfWorkFactory = makeUnitOfWorkFactory();
        orchestrationFactory = vi.fn().mockReturnValue(mockOrchestrator);
        useCase = new SignupEmailUseCase(unitOfWorkFactory, orchestrationFactory as any, mockLogger);
    });

    it('runs the orchestrator inside a unit-of-work transaction', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', fullName: 'John Doe'});
        await useCase.handle(command, 'trace-1');
        expect(unitOfWorkFactory.create).toHaveBeenCalledOnce();
        expect(orchestrationFactory).toHaveBeenCalledOnce();
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', fullName: 'John Doe'});
        await useCase.handle(command, 'trace-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command, {ip: undefined});
    });

    it('passes audit.ip to orchestrator.execute so the rate limiter can key on it', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', fullName: 'John Doe'});
        await useCase.handle(command, 'trace-1', {ip: '1.1.1.1', userAgent: 'jest'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command, {ip: '1.1.1.1'});
    });

    it('logs success (info) after a successful signup', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', fullName: 'John Doe'});
        await useCase.handle(command, 'trace-1');
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws SignUpEmailAlreadyExistsError from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new SignUpEmailAlreadyExistsError());
        await expect(useCase.handle(command, 'trace-1')).rejects.toBeInstanceOf(SignUpEmailAlreadyExistsError);
    });

    it('logs the error when signup fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new SignUpEmailAlreadyExistsError());
        await useCase.handle(command, 'trace-1').catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });

    it('does not swallow the error (error propagates)', async () => {
        const originalError = new SignUpEmailAlreadyExistsError();
        mockOrchestrator.execute.mockRejectedValueOnce(originalError);
        const caught = await useCase.handle(command, 'trace-1').catch((e) => e);
        expect(caught).toBe(originalError);
    });
});
