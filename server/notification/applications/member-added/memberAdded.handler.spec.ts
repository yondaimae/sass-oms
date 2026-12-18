import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MemberAddedHandler} from './memberAdded.handler';
import {NotificationDispatcher} from '@/server/notification/domain/services/notificationDispatcher.service';
import {IProfileRecipientRepository} from '@/server/notification/domain/contracts/profileRecipient.repository';
import {IWorkSpaceNameRepository} from '@/server/notification/domain/contracts/workSpaceName.repository';
import {MemberAddedToWorkspaceEvent} from '@/server/users/domain/events/memberAddedToWorkspace.event';
import {ILogger} from '@/server/logger/domain/repositories/logger.interface';

// docs/fix/users/add-member-from-other-tenant.md
const BASE_URL = 'https://app.test';
const event = (addedBy: string | null = 'owner-1', roleId = 'OPERATOR') => new MemberAddedToWorkspaceEvent('person-1', 'ws-1', roleId, addedBy);

describe('MemberAddedHandler', () => {
    let dispatcher: NotificationDispatcher;
    let profiles: IProfileRecipientRepository;
    let workspaces: IWorkSpaceNameRepository;
    let logger: ILogger;
    let handler: MemberAddedHandler;
    const text = () => {
        const [message] = vi.mocked(dispatcher.notify).mock.calls[0];
        return {message, body: `${message.title}\n${message.lines.join('\n')}`};
    };

    beforeEach(() => {
        dispatcher = {notify: vi.fn().mockResolvedValue(undefined)} as unknown as NotificationDispatcher;
        profiles = {
            findRecipientByProfileId: vi.fn().mockImplementation(async (id: string) =>
                id === 'person-1' ? {name: 'สมชาย ใจดี', email: 'somchai@example.com'} : {name: 'เจ้าของ หอพัก', email: 'owner@example.com'}),
        };
        workspaces = {findNameById: vi.fn().mockResolvedValue('หอพักสุขใจ')};
        logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as ILogger;
        handler = new MemberAddedHandler(dispatcher, profiles, workspaces, BASE_URL, logger);
    });

    it('Rule F: tells the person who added them, as which role, to which dorm, with a link to the workspaces page', async () => {
        await handler.handle(event());

        expect(vi.mocked(dispatcher.notify).mock.calls[0][1]).toEqual([{name: 'สมชาย ใจดี', email: 'somchai@example.com'}]);
        const {message, body} = text();
        expect(body).toContain('หอพักสุขใจ');
        expect(body).toContain('เจ้าของ หอพัก');
        expect(body).toContain('ผู้ดูแล'); // OPERATOR
        expect(message.link?.url).toBe('https://app.test/workspaces');
    });

    it('Rule F: still sends when the person who added them is unknown', async () => {
        await handler.handle(event(null, 'OWNER'));
        const {body} = text();
        expect(body).toContain('หอพักสุขใจ');
        expect(body).toContain('เจ้าของ');
    });

    it('Rule G: does not throw when sending fails, and logs no email address', async () => {
        vi.mocked(dispatcher.notify).mockRejectedValueOnce(new Error('smtp down'));
        await expect(handler.handle(event())).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalled();
        expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('somchai@example.com');
    });

    it('Rule G: skips when the person no longer exists', async () => {
        vi.mocked(profiles.findRecipientByProfileId).mockResolvedValueOnce(null);
        await handler.handle(event());
        expect(dispatcher.notify).not.toHaveBeenCalled();
    });
});
