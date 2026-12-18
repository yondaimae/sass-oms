import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ErrorDigestHandler} from './errorDigest.handler';
import {NotificationDispatcher} from '@/server/notification/domain/services/notificationDispatcher.service';
import {IPlatformAdminRecipientRepository} from '@/server/notification/domain/contracts/platformAdminRecipient.repository';
import {ErrorDigestReadyEvent} from '@/server/logger/domain/events/errorDigestReady.event';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

// docs/feature/logger/error-digest-email.md
const SINCE = new Date('2026-10-06T01:00:00.000Z');
const UNTIL = new Date('2026-10-07T01:00:00.000Z');
const admins = [{name: 'Admin', email: 'admin@codenormal.com'}];
const event = (overrides: Partial<ErrorDigestReadyEvent['summary']> = {}) => new ErrorDigestReadyEvent(SINCE, UNTIL, {
    unexpectedTotal: 5, expectedTotal: 40, groupCount: 2,
    groups: [
        {action: 'InvoiceBatchCreate', layer: 'usecase', message: 'Cannot read properties of undefined', count: 4, lastSeenAt: UNTIL, exampleTraceId: 'trace-a'},
        {action: 'MeterRecordCreate', layer: 'usecase', message: 'timeout', count: 1, lastSeenAt: UNTIL, exampleTraceId: 'trace-b'},
    ],
    ...overrides,
});

describe('ErrorDigestHandler', () => {
    let dispatcher: NotificationDispatcher;
    let recipients: IPlatformAdminRecipientRepository;
    let logger: ILogger;
    let handler: ErrorDigestHandler;
    const text = () => {
        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        return `${message.title}\n${message.lines.join('\n')}`;
    };

    beforeEach(() => {
        dispatcher = {notify: vi.fn().mockResolvedValue(undefined)} as unknown as NotificationDispatcher;
        recipients = {listPlatformAdminRecipients: vi.fn().mockResolvedValue(admins)};
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
        handler = new ErrorDigestHandler(dispatcher, recipients, logger);
    });

    it('Rule E: emails every platform admin a grouped summary with trace ids', async () => {
        await handler.handle(event());
        expect(vi.mocked(dispatcher.notify).mock.calls[0][1]).toEqual(admins);
        const body = text();
        expect(body).toContain('5');
        expect(body).toContain('InvoiceBatchCreate');
        expect(body).toContain('×4');
        expect(body).toContain('trace-a');
        expect(body).toContain('MeterRecordCreate');
        expect(body).toContain('40'); // expected errors as one number
    });

    it('Rule E: says how many more groups were left out', async () => {
        await handler.handle(event({groupCount: 25}));
        expect(text()).toContain('อีก 23 กลุ่ม');
    });

    it('Rule E: cuts long messages and never includes stack traces', async () => {
        const long = 'x'.repeat(500);
        await handler.handle(event({groups: [{action: 'A', layer: 'usecase', message: long, count: 1, lastSeenAt: UNTIL, exampleTraceId: 't'}]}));
        const body = text();
        expect(body).not.toContain('x'.repeat(201));
        expect(body).not.toMatch(/\n\s+at /);
    });

    it('Rule E: does not throw when sending fails', async () => {
        vi.mocked(dispatcher.notify).mockRejectedValueOnce(new Error('smtp down'));
        await expect(handler.handle(event())).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
    });

    it('does nothing when there is no platform admin', async () => {
        vi.mocked(recipients.listPlatformAdminRecipients).mockResolvedValueOnce([]);
        await handler.handle(event());
        expect(dispatcher.notify).not.toHaveBeenCalled();
    });
});
