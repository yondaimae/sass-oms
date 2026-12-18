import {describe, it, expect, vi} from 'vitest';

const subscribe = vi.fn();
const handler = {handle: vi.fn()};
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/share/events/eventBus.factory', () => ({createEventBus: () => ({subscribe, publish: vi.fn(), unsubscribe: vi.fn()})}));
vi.mock('@/server/notification/di/notificationHandlers.container', () => ({errorDigestNotificationHandlers: () => ({errorDigestHandler: handler})}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: vi.fn()}));

import {errorDigestContainer} from './errorDigest.container';
import {ERROR_DIGEST_READY_EVENT} from '@/server/logger/domain/events/errorDigestReady.event';

describe('errorDigestContainer', () => {
    it('subscribes the email handler to the digest event', () => {
        errorDigestContainer();
        expect(subscribe).toHaveBeenCalledWith(ERROR_DIGEST_READY_EVENT, handler);
    });
});
