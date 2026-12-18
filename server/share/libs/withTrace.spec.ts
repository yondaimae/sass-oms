import {describe, it, expect, vi} from 'vitest';
import {notFound, redirect} from 'next/navigation';
import {DynamicServerError} from 'next/dist/client/components/hooks-server-context';
import {withTrace, setAuditContext, getAuditContext} from './withTrace';

describe('getAuditContext()', () => {
    it('returns empty object when called outside withTrace', () => {
        expect(getAuditContext()).toEqual({});
    });

    it('returns only traceId before setAuditContext is called', async () => {
        await withTrace(async (traceId) => {
            expect(getAuditContext()).toEqual({traceId});
            return null;
        }, () => null);
    });

    it('returns traceId + audit after setAuditContext, even from a nested async call', async () => {
        await withTrace(async (traceId) => {
            setAuditContext({ip: '127.0.0.1', userAgent: 'vitest', actorId: 'actor-1'});

            const nestedCall = async () => {
                const anotherLevelDeeper = async () => getAuditContext();
                return anotherLevelDeeper();
            };

            expect(await nestedCall()).toEqual({
                traceId,
                audit: {ip: '127.0.0.1', userAgent: 'vitest', actorId: 'actor-1'},
            });
            return null;
        }, () => null);
    });

    it('propagates workSpaceId through setAuditContext, even from a nested async call (needed by StoragePublicService for cross-tenant ownership checks)', async () => {
        await withTrace(async (traceId) => {
            setAuditContext({ip: '127.0.0.1', userAgent: 'vitest', actorId: 'actor-1', workSpaceId: 'ws-1'});

            const nestedCall = async () => {
                const anotherLevelDeeper = async () => getAuditContext();
                return anotherLevelDeeper();
            };

            expect(await nestedCall()).toEqual({
                traceId,
                audit: {ip: '127.0.0.1', userAgent: 'vitest', actorId: 'actor-1', workSpaceId: 'ws-1'},
            });
            return null;
        }, () => null);
    });

    it('keeps separate context between concurrent withTrace runs', async () => {
        const results = await Promise.all([
            withTrace(async () => {
                setAuditContext({ip: '1.1.1.1', userAgent: 'A'});
                await new Promise((r) => setTimeout(r, 10));
                return getAuditContext();
            }, () => null),
            withTrace(async () => {
                setAuditContext({ip: '2.2.2.2', userAgent: 'B'});
                return getAuditContext();
            }, () => null),
        ]);

        expect(results[0]?.audit?.ip).toBe('1.1.1.1');
        expect(results[1]?.audit?.ip).toBe('2.2.2.2');
    });
});

// Next ใช้การ throw เป็นสัญญาณควบคุม (redirect/notFound/การ render แบบ dynamic) — withTrace ต้องปล่อยผ่าน ไม่แปลงเป็น error response
// ดู docs/fix/security/g6-unexpected-error-message.md
describe('withTrace() and Next.js control-flow signals', () => {
    it('lets redirect() through instead of turning it into an error response', async () => {
        const onError = vi.fn();
        await expect(withTrace(async () => redirect('/signin'), onError)).rejects.toMatchObject({digest: expect.stringContaining('NEXT_REDIRECT')});
        expect(onError).not.toHaveBeenCalled();
    });

    it('lets notFound() through', async () => {
        const onError = vi.fn();
        await expect(withTrace(async () => notFound(), onError)).rejects.toBeDefined();
        expect(onError).not.toHaveBeenCalled();
    });

    it('lets the dynamic-rendering signal through during a build', async () => {
        const onError = vi.fn();
        await expect(withTrace(async () => {
            throw new DynamicServerError('Route /settings used `headers`');
        }, onError)).rejects.toBeInstanceOf(DynamicServerError);
        expect(onError).not.toHaveBeenCalled();
    });

    it('still hands application errors to onError', async () => {
        const result = await withTrace(async () => {
            throw new Error('boom');
        }, (error, traceId) => ({message: (error as Error).message, traceId}));
        expect(result.message).toBe('boom');
    });
});
