import {describe, it, expect, vi, beforeEach} from 'vitest';
import {NotificationDispatcher} from './notificationDispatcher.service';
import {INotificationChannel} from '@/server/notification/domain/channels/notificationChannel';
import {NotificationMessage, NotificationRecipient} from '@/server/notification/domain/notification';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

const makeChannel = (name: string, canReach: (r: NotificationRecipient) => boolean): INotificationChannel => ({
    name,
    canReach: vi.fn(canReach),
    send: vi.fn().mockResolvedValue(undefined),
});

const message: NotificationMessage = {title: 'หัวข้อ', lines: ['บรรทัด 1']};
const emailOnly: NotificationRecipient = {name: 'A', email: 'a@example.com'};
const emailAndLine: NotificationRecipient = {name: 'B', email: 'b@example.com', lineUserId: 'U123'};

describe('NotificationDispatcher', () => {
    let logger: ILogger;

    beforeEach(() => {
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
    });

    it('Rule K: delivers through every channel that can reach the recipient and skips the rest', async () => {
        const email = makeChannel('email', (r) => !!r.email);
        const line = makeChannel('line', (r) => !!r.lineUserId); // ช่องทางที่ 2 เสียบเพิ่มได้โดยไม่แก้ dispatcher/handler
        const dispatcher = new NotificationDispatcher([email, line], logger);

        await dispatcher.notify(message, [emailOnly, emailAndLine]);

        expect(email.send).toHaveBeenCalledTimes(2);
        expect(line.send).toHaveBeenCalledTimes(1);
        expect(line.send).toHaveBeenCalledWith(message, emailAndLine);
    });

    it('Rule K: continues with the other channels and recipients when one channel fails', async () => {
        const email = makeChannel('email', (r) => !!r.email);
        const line = makeChannel('line', (r) => !!r.lineUserId);
        vi.mocked(email.send).mockRejectedValueOnce(new Error('smtp down'));
        const dispatcher = new NotificationDispatcher([email, line], logger);

        await dispatcher.notify(message, [emailAndLine, emailOnly]);

        expect(line.send).toHaveBeenCalledWith(message, emailAndLine); // email พังแต่ line ยังส่ง
        expect(email.send).toHaveBeenCalledTimes(2); // recipient ถัดไปยังถูกส่ง
    });

    it('Rule J: never throws, even when every delivery fails, and logs the failure', async () => {
        const email = makeChannel('email', () => true);
        vi.mocked(email.send).mockRejectedValue(new Error('smtp down'));
        const dispatcher = new NotificationDispatcher([email], logger);

        await expect(dispatcher.notify(message, [emailOnly])).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
    });

    it('does not put the recipient address into the failure log', async () => {
        const email = makeChannel('email', () => true);
        vi.mocked(email.send).mockRejectedValue(new Error('smtp down'));
        await new NotificationDispatcher([email], logger).notify(message, [emailOnly]);
        expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('a@example.com');
    });

    it('does nothing for an empty recipient list', async () => {
        const email = makeChannel('email', () => true);
        await new NotificationDispatcher([email], logger).notify(message, []);
        expect(email.send).not.toHaveBeenCalled();
    });
});
