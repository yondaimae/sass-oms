import {afterEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';
import {mapErrorToResponse} from './error-mapper';
import {DomainError} from '../domain/errors/domain.error';

// G6 — docs/fix/security/g6-unexpected-error-message.md
class SampleDomainError extends DomainError {
    readonly code = 'error.room.nameExist';

    constructor() {
        super('error.room.nameExist', 400);
    }
}

const PRISMA_MESSAGE = 'Invalid `prisma.room.findMany()` invocation: column "workSpaceId" does not exist';

describe('mapErrorToResponse', () => {
    afterEach(() => vi.restoreAllMocks());

    it('Rule A: never returns the internal message of an unexpected error to the client', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const response = mapErrorToResponse(new Error(PRISMA_MESSAGE), 'trace-1');
        expect(response.message).toBe('error.common.common');
        expect(JSON.stringify(response)).not.toContain('workSpaceId');
    });

    it('Rule B: logs the unexpected error with its traceId on the server', () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const error = new Error(PRISMA_MESSAGE);
        mapErrorToResponse(error, 'trace-1');
        expect(log).toHaveBeenCalledWith(expect.stringContaining('trace-1'), error);
    });

    it('Rule B: logs a thrown non-Error value too', () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const response = mapErrorToResponse('boom', 'trace-2');
        expect(response.code).toBe('UNKNOWN_ERROR');
        expect(log).toHaveBeenCalledWith(expect.stringContaining('trace-2'), 'boom');
    });

    it('Rule C: keeps the code, status and message of a DomainError', () => {
        expect(mapErrorToResponse(new SampleDomainError(), 'trace-3')).toMatchObject({
            success: false, code: 'error.room.nameExist', statusCode: 400, message: 'error.room.nameExist', traceId: 'trace-3',
        });
    });

    it('Rule C: keeps validation issues of a ZodError', () => {
        const result = z.object({name: z.string()}).safeParse({});
        const response = mapErrorToResponse(result.error, 'trace-4');
        expect(response).toMatchObject({code: 'VALIDATION_ERROR', statusCode: 400});
        expect(response.issues?.[0].path).toEqual(['name']);
    });

    it('Rule C: does not log expected errors', () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        mapErrorToResponse(new SampleDomainError(), 'trace-5');
        mapErrorToResponse(z.object({name: z.string()}).safeParse({}).error, 'trace-5');
        expect(log).not.toHaveBeenCalled();
    });

    it('Rule D: keeps the traceId and SERVER_ERROR code so support can find the log', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect(mapErrorToResponse(new Error('x'), 'trace-6')).toMatchObject({
            success: false, code: 'SERVER_ERROR', statusCode: 500, traceId: 'trace-6',
        });
    });
});
