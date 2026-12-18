import {describe, it, expect, vi} from 'vitest';

const subscribe = vi.fn();
const handler = {handle: vi.fn()};
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/share/events/eventBus.factory', () => ({createEventBus: () => ({subscribe, publish: vi.fn(), unsubscribe: vi.fn()})}));
vi.mock('@/server/notification/di/notificationHandlers.container', () => ({memberNotificationHandlers: () => ({memberAddedHandler: handler})}));
vi.mock('@/server/tenant/di/tenantLimitPublic.container', () => ({tenantLimitPublicService: vi.fn()}));
vi.mock('@/server/auth/di/authAccountPublic.container', () => ({authAccountPublicService: vi.fn()}));
vi.mock('@/server/storage/di/storagePublic.container', () => ({storagePublicService: vi.fn()}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: vi.fn()}));

import {userContainer} from './user.container';
import {MEMBER_ADDED_TO_WORKSPACE_EVENT} from '@/server/users/domain/events/memberAddedToWorkspace.event';

// docs/fix/users/add-member-from-other-tenant.md
describe('userContainer', () => {
    it('subscribes the member-added email handler to the member-added event', () => {
        userContainer();
        expect(subscribe).toHaveBeenCalledWith(MEMBER_ADDED_TO_WORKSPACE_EVENT, handler);
    });
});
